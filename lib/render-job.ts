import fs from "fs"
import sharp from "sharp"
import { readMedia, writeMedia, mediaExists } from "@/lib/media"
import { randomBytes } from "crypto"
import { markRenderProviderUnavailable, noteRenderResult } from "@/lib/ai/render-status"
import {
  getProduct,
  normalizeOptions,
  optionLabel,
  photoKindFor,
  productTitle,
  type PhotoKind,
  type RenderOptions,
} from "@/lib/catalog"
import type { LogoTransform } from "@/lib/logo-placement"
import { affiliateLinks, type AffiliateVehicle } from "@/lib/affiliates"
import { chooseProvider } from "@/lib/ai/providers"
import { logRenderCost, RenderQualityError, runEditPipeline } from "@/lib/ai/pipeline"
import { openaiUsageTokens } from "@/lib/ai/openai"
import { ImageProviderError } from "@/lib/ai/fallback"
import { NoVisibleChangeError } from "@/lib/visible"
import { settleVariants } from "@/lib/render-variants"
import { withDatabaseRetry } from "@/lib/db-retry"
import { noteMemory, peakRenderRss } from "@/lib/render-memory"
import { trackOptedInDevice } from "@/lib/analytics"
import { chargeForRender, creditSnapshot, guestRenderCharge, refundCharge } from "@/lib/billing"
import { settleUserReferral } from "@/lib/referrals"
import { prisma } from "@/lib/db"
import { equalsFold } from "@/lib/database-url"
import { renderPath, uploadPath } from "@/lib/paths"
import { hitRateLimit } from "@/lib/rate-limit"
import { assertRenderOutput, normalizePhoto, RenderOutputError } from "@/lib/images"
import { calipersHidden, looksHeadOn } from "@/lib/framing"
import { validateUploadMeta } from "@/lib/uploads"
import { renderOutput, UPLOAD_EDGE, type OutputTier } from "@/lib/plans"
import { cacheUsesHd, resolveRenderHd, withHdFallback, type RenderQualityChoice } from "@/lib/render-quality"
import { selectionBlock } from "@/lib/fitment/selection"
import { lookupLocalFitment } from "@/lib/fitment"
import { withRenderSlot } from "@/lib/render-slot"
import { RENDER_DEADLINE_MS, RENDER_HEARTBEAT_MS, STALE_RENDER_MS, UNFINISHED_RENDER } from "@/lib/render-progress"
import { MAX_RENDER_MODS } from "@/lib/studio-flow"
import { refundStrandedRenderCredits } from "@/lib/stranded-credit"
import { finishGuestRender, holdGuestRender, releaseStaleGuestHolds, reuseGuestStack } from "@/lib/guest-render"
import { OPENAI_INVALID_SIZE, openAIInvalidValue } from "@/lib/ai/openai"
import { photoHash, readRenderCache, renderCacheKey, saveRenderCache } from "@/lib/render-cache"

export class JobError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message)
  }
}

/** Device and signed-in session stay at 12 per 10 minutes. Shared wifi gets a looser IP cap. */
export async function uploadRateLimited(input: { deviceId: string; userId: string | null; ip: string }) {
  if (await hitRateLimit(`upload:device:${input.deviceId}`, 12, 10 * 60)) return "device" as const
  if (input.userId && (await hitRateLimit(`upload:session:${input.userId}`, 12, 10 * 60))) return "session" as const
  if (await hitRateLimit(`upload:ip:${input.ip}`, 60, 10 * 60)) return "ip" as const
  return null
}

export async function saveUpload(input: {
  deviceId: string
  userId: string | null
  bytes: Buffer
  mime: string
  kind: PhotoKind
  ip: string
}) {
  const meta = validateUploadMeta({ size: input.bytes.length, mime: input.mime })
  if (!meta.ok) throw new JobError(400, "bad_upload", meta.message)
  const limited = await uploadRateLimited({ deviceId: input.deviceId, userId: input.userId, ip: input.ip })
  if (limited === "device" || limited === "session") {
    throw new JobError(429, "rate_limited", "Too many uploads from this device. Try again in a few minutes.")
  }
  if (limited === "ip") {
    throw new JobError(429, "rate_limited", "Too many uploads from this network. Try again in a few minutes.")
  }
  let normalized
  try {
    normalized = await normalizePhoto(input.bytes, UPLOAD_EDGE)
  } catch (error) {
    throw new JobError(400, "bad_upload", error instanceof Error ? error.message : "Could not read that photo.")
  }
  const row = await prisma.upload.create({
    data: {
      deviceId: input.deviceId,
      userId: input.userId,
      path: "pending",
      width: normalized.width,
      height: normalized.height,
      mime: "image/jpeg",
      kind: input.kind,
    },
  })
  const file = uploadPath(row.id)
  await writeMedia(file, normalized.jpeg)
  const saved = await prisma.upload.update({ where: { id: row.id }, data: { path: file } })
  let headOn = false
  let calipersHiddenFlag = false
  try {
    headOn = (await looksHeadOn(normalized.jpeg)).headOn
    calipersHiddenFlag = (await calipersHidden(normalized.jpeg)).hidden
  } catch {
    headOn = false
    calipersHiddenFlag = false
  }
  return { ...saved, headOn, calipersHidden: calipersHiddenFlag }
}

type RenderInput = {
  deviceId: string
  userId: string | null
  uploadId: string
  productId: string
  options?: RenderOptions
  parentRenderId?: string | null
  carLabel?: string
  vehicle?: AffiliateVehicle | null
  shopSlug?: string | null
  photoKind?: PhotoKind
  quality?: RenderQualityChoice | null
  sharePublic?: boolean
  ip: string
  userAgent?: string
  guestId?: string | null
  clientRequestId?: string | null
}

type PaidCharge = Exclude<Awaited<ReturnType<typeof chargeForRender>>, { source: "none" }>

type PreparedRender = {
  input: RenderInput
  charge: PaidCharge
  product: NonNullable<ReturnType<typeof getProduct>>
  upload: { id: string; path: string; kind: string }
  parent: { id: string } | null
  options: RenderOptions
  logo?: { png: Buffer; placement: string; lines: string[]; scale?: number; transform?: LogoTransform }
  prior: string[]
  photoKind: string
  cacheKey: string | null
  cacheTier: OutputTier
  cached: { bytes: Buffer; width: number; height: number; provider: string; model: string; demo: boolean } | null
  outputTier: OutputTier
  requestedHd: boolean
}

const inflightRenders = new Map<string, Promise<void>>()

export function waitForRenderJob(id: string) {
  return inflightRenders.get(id) ?? Promise.resolve()
}

export async function createRender(input: RenderInput) {
  const prepared = await prepareRender(input)
  try {
    const result = await executePrepared(prepared)
    noteRenderResult(result.providerProduced)
    return result
  } catch (error) {
    if (error instanceof JobError && error.code === "provider_unavailable") markRenderProviderUnavailable()
    await refundCharge({ source: prepared.charge.source, deviceId: input.deviceId, userId: input.userId, guestId: input.guestId, stackRootId: stackRootOf(prepared.charge) })
    if (error instanceof ImageProviderError) {
      throw new JobError(503, "provider_unavailable", "Rendering is temporarily unavailable, you weren't charged")
    }
    if (error instanceof JobError) throw error
    if (error instanceof RenderOutputError) {
      throw new JobError(502, "bad_render_output", error.message)
    }
    if (error instanceof NoVisibleChangeError) {
      throw new JobError(422, "no_visible_change", "That edit did not change the photo, so the render was not charged.")
    }
    if (openAIInvalidValue(error)) {
      throw new JobError(422, "invalid_value", OPENAI_INVALID_SIZE)
    }
    console.error(JSON.stringify({ event: "render_failed", message: error instanceof Error ? error.message : String(error) }))
    throw new JobError(502, "render_failed", "The edit failed and the render was returned. Try once more.")
  }
}

export async function enqueueRender(input: RenderInput) {
  await expireStaleRenderJobs()
  if (input.clientRequestId) {
    const existing = await findOwnedJob(input.clientRequestId, input)
    if (existing) return publicJob(existing)
  }
  let job
  try {
    job = await prisma.renderJob.create({
      data: {
        clientRequestId: input.clientRequestId || null,
        deviceId: input.deviceId,
        userId: input.userId,
        guestId: input.guestId || null,
        status: "running",
        stage: "preparing",
        uploadId: input.uploadId,
        productId: input.productId,
        optionsJson: JSON.stringify(input.options ?? {}),
        parentRenderId: input.parentRenderId,
        carLabel: input.carLabel?.slice(0, 80) || null,
        vehicleJson: input.vehicle ? JSON.stringify(input.vehicle) : null,
        shopSlug: input.shopSlug,
        photoKind: input.photoKind,
        startedAt: new Date(),
      },
    })
  } catch {
    if (input.clientRequestId) {
      const existing = await findOwnedJob(input.clientRequestId, input)
      if (existing) return publicJob(existing)
    }
    throw new JobError(502, "render_failed", UNFINISHED_RENDER)
  }
  let prepared: PreparedRender
  try {
    prepared = await prepareRender(input)
  } catch (error) {
    const code = error instanceof JobError ? error.code : "render_failed"
    const message = error instanceof JobError ? error.message : UNFINISHED_RENDER
    await prisma.renderJob.update({
      where: { id: job.id },
      data: { status: "failed", stage: "failed", errorCode: code, error: message },
    })
    throw error
  }
  try {
    await prisma.renderJob.update({
      where: { id: job.id },
      data: { chargeSource: prepared.charge.source, stackRootId: stackRootOf(prepared.charge) ?? null, photoKind: prepared.photoKind, startedAt: new Date() },
    })
  } catch (error) {
    // The job row does not know what was charged, so no later sweep could refund it. Return it now.
    await refundCharge({ source: prepared.charge.source, deviceId: input.deviceId, userId: input.userId, guestId: input.guestId, stackRootId: stackRootOf(prepared.charge) })
    await prisma.renderJob.updateMany({
      where: { id: job.id, status: "running" },
      data: { status: "failed", stage: "failed", errorCode: "render_failed", error: UNFINISHED_RENDER, refunded: true },
    }).catch(() => undefined)
    console.error(JSON.stringify({ event: "render_failed", message: error instanceof Error ? error.message : String(error) }))
    throw new JobError(502, "render_failed", UNFINISHED_RENDER)
  }
  const work = runQueuedRender(job.id, prepared).finally(() => inflightRenders.delete(job.id))
  inflightRenders.set(job.id, work)
  const queued = await prisma.renderJob.findUnique({ where: { id: job.id } })
  return publicJob(queued ?? job)
}

async function findOwnedJob(clientRequestId: string, input: { deviceId: string; userId: string | null }) {
  return prisma.renderJob.findFirst({
    where: {
      clientRequestId,
      OR: input.userId ? [{ deviceId: input.deviceId }, { userId: input.userId }] : [{ deviceId: input.deviceId }],
    },
  })
}

export async function readRenderJob(id: string, actor: { deviceId: string; userId: string | null }) {
  return withDatabaseRetry(() => readRenderJobOnce(id, actor))
}

async function readRenderJobOnce(id: string, actor: { deviceId: string; userId: string | null }) {
  const row = await ownedJob(id, actor)
  if (!row) throw new JobError(404, "missing_job", "That render is not on this account.")
  if (row.status === "running" && isStaleJob(row, Date.now())) {
    await failRenderJob(row.id, { code: "render_timeout", message: UNFINISHED_RENDER })
  }
  const next = await prisma.renderJob.findUnique({ where: { id: row.id } })
  return publicJob(next ?? row)
}

export async function cancelRenderJob(id: string, actor: { deviceId: string; userId: string | null }) {
  const row = await ownedJob(id, actor)
  if (!row) throw new JobError(404, "missing_job", "That render is not on this account.")
  await failRenderJob(row.id, { code: "render_timeout", message: UNFINISHED_RENDER })
  const next = await prisma.renderJob.findUnique({ where: { id: row.id } })
  return publicJob(next ?? row)
}

/** Orphaned (no heartbeat for STALE_RENDER_MS) or past the hard RENDER_DEADLINE_MS. */
function isStaleJob(row: { startedAt: Date | null; updatedAt: Date }, now: number) {
  if (now - row.updatedAt.getTime() >= STALE_RENDER_MS) return true
  return Boolean(row.startedAt && now - row.startedAt.getTime() >= RENDER_DEADLINE_MS)
}

export async function expireStaleRenderJobs(now = Date.now()) {
  const rows = await prisma.renderJob.findMany({
    where: {
      status: "running",
      OR: [{ updatedAt: { lt: new Date(now - STALE_RENDER_MS) } }, { startedAt: { lt: new Date(now - RENDER_DEADLINE_MS) } }],
    },
    select: { id: true },
  })
  for (const row of rows) {
    await failRenderJob(row.id, { code: "render_timeout", message: UNFINISHED_RENDER })
  }
  return rows.length
}

export async function recoverInterruptedRenders() {
  // Only stale jobs: during a zero-downtime deploy the old instance may still be finishing a live render.
  const expired = await expireStaleRenderJobs(Date.now())
  await releaseStaleGuestHolds()
  const refunded = await refundStrandedRenderCredits()
  return { expired, refunded: refunded.length }
}

async function ownedJob(id: string, actor: { deviceId: string; userId: string | null }) {
  return prisma.renderJob.findFirst({
    where: {
      id,
      OR: actor.userId ? [{ deviceId: actor.deviceId }, { userId: actor.userId }] : [{ deviceId: actor.deviceId }],
    },
  })
}

async function failRenderJob(id: string, failure: { code: string; message: string }) {
  if (failure.code === "provider_unavailable") markRenderProviderUnavailable()
  const row = await prisma.renderJob.findUnique({ where: { id } })
  if (!row || row.status !== "running") return
  if (row.chargeSource === "guest" && row.guestId && !row.refunded) {
    const claimed = await prisma.$transaction(async (tx) => {
      const updated = await tx.renderJob.updateMany({
        where: { id, status: "running" },
        data: { status: "failed", stage: "failed", errorCode: failure.code, error: failure.message, refunded: true },
      })
      if (updated.count !== 1) return false
      await tx.guestClaim.updateMany({
        where: { id: row.guestId!, status: "held", renderId: null },
        data: { status: "released" },
      })
      return true
    })
    if (claimed) await trackRenderOutcome(row, failure.code)
    return
  }
  const claimed = await prisma.renderJob.updateMany({
    where: { id, status: "running" },
    data: { status: "failed", stage: "failed", errorCode: failure.code, error: failure.message },
  })
  if (claimed.count !== 1) return
  await trackRenderOutcome(row, failure.code)
  if (row.refunded || !isChargeSource(row.chargeSource) || !row.userId) return
  await refundCharge({ source: row.chargeSource, deviceId: row.deviceId, userId: row.userId, guestId: row.guestId, stackRootId: row.stackRootId })
  await prisma.renderJob.update({ where: { id }, data: { refunded: true } })
}

async function trackRenderOutcome(row: { deviceId: string; userId: string | null; productId: string }, reason: string) {
  const product = getProduct(row.productId)
  await trackOptedInDevice({
    deviceId: row.deviceId,
    userId: row.userId,
    name: "render_failed",
    props: { category: product?.category ?? "unknown", part: row.productId, reason },
  })
}

function isChargeSource(source: string | null): source is PaidCharge["source"] {
  return source === "intro" || source === "plan" || source === "bonus" || source === "topup" || source === "guest" || source === "cache" || source === "stack"
}

function publicJob(row: {
  id: string
  status: string
  stage: string
  error: string | null
  errorCode: string | null
  refunded: boolean
  resultJson: string | null
  renderId: string | null
}) {
  let result: unknown = null
  if (row.status === "done" && row.resultJson) {
    try {
      result = JSON.parse(row.resultJson)
    } catch {
      result = null
    }
  }
  return {
    id: row.id,
    status: row.status,
    stage: row.stage,
    error: row.error,
    errorCode: row.errorCode,
    refunded: row.refunded,
    renderId: row.renderId,
    result,
  }
}

async function touchStage(id: string, stage: string) {
  try {
    await withDatabaseRetry(() => prisma.renderJob.updateMany({ where: { id, status: "running" }, data: { stage } }))
  } catch (error) {
    console.error(JSON.stringify({ event: "render_stage_failed", stage, message: error instanceof Error ? error.message : String(error) }))
  }
}

async function runQueuedRender(id: string, prepared: PreparedRender) {
  const timeout = setTimeout(() => {
    void failRenderJob(id, { code: "render_timeout", message: UNFINISHED_RENDER })
  }, RENDER_DEADLINE_MS)
  // A single provider call can outlast STALE_RENDER_MS without a stage change, so keep the heartbeat fresh.
  const heartbeat = setInterval(() => {
    void prisma.renderJob.updateMany({ where: { id, status: "running" }, data: { updatedAt: new Date() } }).catch(() => undefined)
  }, RENDER_HEARTBEAT_MS)
  try {
    noteMemory("preparing")
    await touchStage(id, "preparing")
    const result = await executePrepared(prepared, async () => {
      const current = await withDatabaseRetry(() => prisma.renderJob.findUnique({ where: { id }, select: { status: true } }))
      return current?.status !== "running"
    }, (stage) => touchStage(id, stage))
    const saved = await withDatabaseRetry(() => prisma.renderJob.updateMany({
      where: { id, status: "running" },
      data: {
        status: "done",
        stage: "done",
        renderId: result.render.id,
        resultJson: JSON.stringify(result),
        error: null,
        errorCode: null,
      },
    }))
    if (saved.count === 1) {
      await trackOptedInDevice({
        deviceId: prepared.input.deviceId,
        userId: prepared.input.userId,
        name: "render_succeeded",
        props: { category: prepared.product.category, part: prepared.product.id },
      })
    }
    noteRenderResult(result.providerProduced)
  } catch (error) {
    const invalid = openAIInvalidValue(error)
    const code = error instanceof ImageProviderError
      ? "provider_unavailable"
      : invalid
      ? "invalid_value"
      : error instanceof RenderOutputError
      ? "bad_render_output"
      : error instanceof RenderQualityError
        ? "visual_qa"
        : error instanceof JobError
        ? error.code
        : "render_failed"
    const message = error instanceof ImageProviderError
      ? "Rendering is temporarily unavailable, you weren't charged"
      : invalid
      ? OPENAI_INVALID_SIZE
      : error instanceof RenderOutputError
      ? error.message
      : error instanceof RenderQualityError
        ? "That edit didn't pass a visual check, so it wasn't saved and wasn't charged."
        : error instanceof NoVisibleChangeError
        ? "That edit did not change the photo, so the render was not charged."
        : error instanceof JobError && error.code === "no_visible_change"
          ? error.message
          : UNFINISHED_RENDER
    const reported = error instanceof NoVisibleChangeError ? "no_visible_change" : code
    if (error instanceof RenderQualityError) console.warn(JSON.stringify({ event: "render_failed", code: "visual_qa", reason: error.reason }))
    await failRenderJob(id, { code: reported, message })
    if (!(error instanceof JobError) && !(error instanceof NoVisibleChangeError) && !(error instanceof RenderQualityError) && !invalid) {
      console.error(JSON.stringify({ event: "render_failed", message: error instanceof Error ? error.message : String(error) }))
    }
  } finally {
    clearTimeout(timeout)
    clearInterval(heartbeat)
  }
}

export async function reuseSignedInStackCharge(input: RenderInput): Promise<PaidCharge | null> {
  if (!input.userId || !input.parentRenderId) return null
  let current: string | null = input.parentRenderId
  let root: { id: string; parentRenderId: string | null; commercial: boolean; outputTier: string; entitlement: string } | null = null
  while (current) {
    root = await prisma.render.findFirst({
      where: { id: current, userId: input.userId, deviceId: input.deviceId, variantOfId: null },
      select: { id: true, parentRenderId: true, commercial: true, outputTier: true, entitlement: true },
    })
    if (!root) return null
    current = root.parentRenderId
  }
  if (!root || root.entitlement === "cache" || root.entitlement === "stack") return null
  if (await prisma.renderJob.findFirst({ where: { renderId: root.id, refunded: true }, select: { id: true } })) return null

  // One paid root funds at most MAX_RENDER_MODS logical renders across the entire tree.
  // Count siblings as well as the direct ancestry so a shallow parent cannot be reused forever.
  let count = 1
  let frontier = [root.id]
  while (frontier.length && count < MAX_RENDER_MODS) {
    const children = await prisma.render.findMany({
      where: { userId: input.userId, deviceId: input.deviceId, variantOfId: null, parentRenderId: { in: frontier } },
      select: { id: true },
    })
    const refunded = children.length
      ? new Set((await prisma.renderJob.findMany({ where: { renderId: { in: children.map((row) => row.id) }, refunded: true }, select: { renderId: true } })).map((job) => job.renderId).filter((id): id is string => Boolean(id)))
      : new Set<string>()
    const fundedChildren = children.filter((row) => !refunded.has(row.id))
    count += fundedChildren.length
    frontier = fundedChildren.map((row) => row.id)
  }
  if (count >= MAX_RENDER_MODS) return null

  // The row count above only sees finished renders. Reserve atomically so parallel requests off one root
  // cannot all pass the count before any of them saves a row. A failed job releases its slot.
  const reserved = await prisma.render.updateMany({
    where: { id: root.id, stackUsed: { lt: MAX_RENDER_MODS - 1 } },
    data: { stackUsed: { increment: 1 } },
  })
  if (reserved.count !== 1) return null

  const snap = await creditSnapshot(input.deviceId, input.userId)
  return { source: "stack", watermark: false, variants: snap.variants, hd: root.outputTier === "hd", priority: snap.priority, logo: snap.logo, commercial: root.commercial, planId: snap.planId, stackRootId: root.id }
}

function stackRootOf(charge: PaidCharge) {
  return "stackRootId" in charge ? charge.stackRootId : undefined
}

function cacheChargeFromSnapshot(snap: Awaited<ReturnType<typeof creditSnapshot>>): PaidCharge {
  return { source: "cache", watermark: false, variants: snap.variants, hd: snap.hd, priority: snap.priority, logo: snap.logo, commercial: snap.commercial, planId: snap.planId }
}

async function guestChargeForRender(input: RenderInput) {
  if (input.parentRenderId && input.guestId) {
    const stack = await reuseGuestStack({ guestId: input.guestId, parentRenderId: input.parentRenderId })
    if (stack.ok) return guestRenderCharge()
    if (stack.reason === "full") {
      throw new JobError(400, "too_many_mods", "A render includes up to 4 mods.")
    }
  }
  const held = await holdGuestRender({
    guestId: input.guestId!,
    deviceId: input.deviceId,
    ip: input.ip,
    userAgent: input.userAgent || "",
  })
  if (!held.ok) throw new JobError(held.status, held.code, held.message)
  return guestRenderCharge()
}

async function prepareRender(input: RenderInput): Promise<PreparedRender> {
  const upload = await prisma.upload.findFirst({
    where: {
      id: input.uploadId,
      OR: input.userId ? [{ deviceId: input.deviceId }, { userId: input.userId }] : [{ deviceId: input.deviceId }],
    },
  })
  if (!upload) throw new JobError(404, "missing_upload", "Upload that photo again.")
  const product = getProduct(input.productId)
  if (!product) throw new JobError(400, "bad_product", "That part is not in the catalog.")
  if (input.photoKind && input.photoKind !== upload.kind) {
    await prisma.upload.update({ where: { id: upload.id }, data: { kind: input.photoKind } })
    upload.kind = input.photoKind
  }
  if (upload.kind !== photoKindFor(product)) {
    throw new JobError(
      400,
      "wrong_photo",
      photoKindFor(product) === "interior"
        ? "Interior parts need a cabin photo."
        : "This part needs an exterior photo.",
    )
  }
  if (input.shopSlug) {
    const shop = await prisma.shop.findFirst({ where: { slug: equalsFold(input.shopSlug), active: true } })
    if (!shop) throw new JobError(404, "missing_shop", "That shop page is not active.")
  }
  if (await hitRateLimit(`render:device:${input.deviceId}`, 12, 60 * 60)) {
    throw new JobError(429, "rate_limited", "Too many renders on this device this hour.")
  }
  if (await hitRateLimit(`render:ip:${input.ip}`, 20, 60 * 60)) {
    throw new JobError(429, "rate_limited", "Too many renders from this network this hour.")
  }

  let parent: { id: string; imagePath: string; deviceId: string; parentRenderId: string | null; label: string; optionLabel: string } | null = null
  if (input.parentRenderId) {
    parent = await prisma.render.findFirst({
      where: {
        id: input.parentRenderId,
        OR: input.userId ? [{ deviceId: input.deviceId }, { userId: input.userId }] : [{ deviceId: input.deviceId }],
      },
    })
    if (!parent) throw new JobError(404, "missing_parent", "The look you are stacking on is gone.")
  }

  const choice = chooseProvider()
  if (!choice.ready) {
    throw new JobError(503, "provider_unconfigured", `Set the API key for ${choice.id}. ${choice.reason}`)
  }
  const options = normalizeOptions(product, input.options)
  if (input.vehicle?.make && input.vehicle.model) {
    const spec = input.vehicle.year
      ? lookupLocalFitment({
          year: input.vehicle.year,
          make: input.vehicle.make,
          model: input.vehicle.model,
          trim: input.vehicle.trim,
        })
      : null
    const block = selectionBlock(
      product,
      {
        year: input.vehicle.year,
        make: input.vehicle.make,
        model: input.vehicle.model,
        trim: input.vehicle.trim,
        body: input.vehicle.body,
        class: input.vehicle.class === "motorcycle" ? "motorcycle" : input.vehicle.class === "car" ? "car" : undefined,
        listed: input.vehicle.listed === false ? false : undefined,
      },
      spec,
      options.size,
    )
    if (block) {
      throw new JobError(
        400,
        "wont_fit",
        product.category === "wheels"
          ? `${block}. Pick a wheel and size this vehicle can use.`
          : `${block}. Pick a part this vehicle can use.`,
      )
    }
  }
  if (product.category === "fleet") {
    const snap = await creditSnapshot(input.deviceId, input.userId)
    if (!snap.logo) {
      throw new JobError(
        403,
        "plan_required",
        "Logo and fleet wraps are included with Business and with the free intro renders.",
      )
    }
  }

  const snap = input.userId ? await creditSnapshot(input.deviceId, input.userId) : null
  const lookupHd = snap
    ? cacheUsesHd({ planHd: snap.hd, introRemaining: snap.introRemaining, choice: input.quality })
    : false
  const sourcePath = parent ? parent.imagePath : upload.path
  let cacheKey: string | null = null
  let cached: PreparedRender["cached"] = null
  if (product.category !== "fleet" && await mediaExists(sourcePath)) {
    cacheKey = renderCacheKey({
      photoHash: photoHash(await readMedia(sourcePath)),
      vehicle: input.vehicle,
      productId: product.id,
      options,
      tier: renderOutput(lookupHd).tier,
      photoKind: upload.kind,
    })
    cached = await readRenderCache(cacheKey)
  }

  // A user's own identical cached result and later mods in the same <=4-mod build do not spend another render.
  const storedOptionsJson = JSON.stringify(input.vehicle ? { ...options, _vehicle: input.vehicle } : options)
  const ownCacheHit = Boolean(cached && input.userId && await prisma.render.findFirst({
    where: { userId: input.userId, deviceId: input.deviceId, uploadId: upload.id, parentRenderId: input.parentRenderId || null, productId: product.id, optionsJson: storedOptionsJson },
    select: { id: true },
  }))
  // Reserve a stack slot only when this request will actually use it, so an own-cache hit never holds one.
  const charge = input.userId
    ? ownCacheHit
      ? cacheChargeFromSnapshot(snap!)
      : (await reuseSignedInStackCharge(input)) ?? await chargeForRender({ deviceId: input.deviceId, userId: input.userId, demo: choice.demo })
    : input.guestId
      ? await guestChargeForRender(input)
      : ({ source: "none", code: "auth_required" } as const)
  if (charge.source === "none") {
    const snap = input.userId ? await creditSnapshot(input.deviceId, input.userId) : null
    const capped = Boolean(snap && snap.introRemaining > 0)
    throw new JobError(
      charge.code === "auth_required" ? 401 : 402,
      charge.code,
      charge.code === "auth_required"
        ? "Sign in to render. Your free intro renders are phone-size, and saved files include a small My Custom Ride watermark."
        : capped
          ? "Today's free renders are full. A plan or a $4.99 top-up still works. Driver is $9.99 a month, Pro is $19.99, and Business is $49."
          : "Your free renders are used. Driver is $9.99 a month, Pro is $19.99, and Business is $49. Annual is about two months free. A $4.99 top-up adds 25 renders.",
    )
  }
  const entitled = charge
  try {
    return await finishPrepare(input, entitled, { product, upload, parent, options, cacheKey, cached, lookupHd })
  } catch (error) {
    // Every failure after the charge (fleet gates, a DB blip in chainLabels, ...) gives the reservation back.
    await refundCharge({ source: entitled.source, deviceId: input.deviceId, userId: input.userId, guestId: input.guestId, stackRootId: stackRootOf(entitled) })
    throw error
  }
}

async function finishPrepare(
  input: RenderInput,
  entitled: PaidCharge,
  ctx: {
    product: NonNullable<ReturnType<typeof getProduct>>
    upload: { id: string; path: string; kind: string }
    parent: { id: string; imagePath: string } | null
    options: RenderOptions
    cacheKey: string | null
    cached: PreparedRender["cached"]
    lookupHd: boolean
  },
): Promise<PreparedRender> {
  const { product, upload, parent, options, cacheKey, cached, lookupHd } = ctx
  if (product.category === "fleet" && !entitled.logo) {
    throw new JobError(
      403,
      "plan_required",
      "Logo and fleet wraps are included with Business and with the free intro renders.",
    )
  }

  let logo: { png: Buffer; placement: string; lines: string[]; scale?: number; transform?: LogoTransform } | undefined
  if (product.category === "fleet") {
    if (!options.logoId) {
      throw new JobError(400, "missing_logo", "Upload a PNG or SVG logo first.")
    }
    const asset = await prisma.logoAsset.findFirst({
      where: { id: options.logoId, deviceId: input.deviceId },
      select: { path: true, bytes: true },
    })
    const logoBytes = asset?.bytes?.byteLength
      ? Buffer.from(asset.bytes)
      : asset?.path && fs.existsSync(asset.path)
        ? fs.readFileSync(asset.path)
        : null
    if (!logoBytes) {
      throw new JobError(404, "missing_logo", "Upload the logo again.")
    }
    logo = {
      png: logoBytes,
      placement: options.placement || "doors",
      lines: [options.company, options.phone, options.website].filter((line): line is string => Boolean(line)),
      scale: options.logoScale,
      transform: options.logoPlacement,
    }
  }
  const prior = parent ? await chainLabels(parent.id) : []
  return {
    input,
    charge: entitled,
    product,
    upload: { id: upload.id, path: parent ? parent.imagePath : upload.path, kind: upload.kind },
    parent: parent ? { id: parent.id } : null,
    options,
    logo,
    prior,
    photoKind: upload.kind,
    cacheKey: product.category === "fleet" ? null : cacheKey,
    cacheTier: renderOutput(lookupHd).tier,
    cached,
    outputTier: renderOutput(resolveRenderHd({ entitledHd: entitled.hd, choice: input.quality })).tier,
    requestedHd: resolveRenderHd({ entitledHd: entitled.hd, choice: input.quality }),
  }
}

async function writeCachedRender(prepared: PreparedRender) {
  const hit = prepared.cached
  if (!hit) throw new JobError(500, "render_failed", "The saved image could not be opened.")
  const { input, product: part, upload: photo, parent, options } = prepared
  const row = await prisma.render.create({
    data: {
      deviceId: input.deviceId,
      userId: input.userId,
      uploadId: photo.id,
      parentRenderId: parent?.id,
      category: part.category,
      productId: part.id,
      label: productTitle(part),
      optionLabel: optionLabel(part, options),
      optionsJson: JSON.stringify(input.vehicle ? { ...options, _vehicle: input.vehicle } : options),
      prompt: "",
      provider: hit.provider || "cache",
      model: hit.model || "cache",
      demo: hit.demo,
      costUsd: 0,
      qaJson: JSON.stringify({ cached: true }),
      attempts: 0,
      watermarked: false,
      imagePath: "pending",
      displayPath: "pending",
      entitlement: prepared.charge.source,
      commercial: prepared.charge.commercial,
      outputTier: prepared.outputTier,
      shopSlug: input.shopSlug,
      carLabel: input.carLabel?.slice(0, 80) || null,
      title: (input.carLabel?.trim() || productTitle(part)).slice(0, 80),
      photoKind: photo.kind,
      sharePublic: input.sharePublic === true ? true : null,
    },
  })
  const clean = renderPath(row.id, "clean")
  const display = renderPath(row.id, "display")
  await writeMedia(clean, hit.bytes)
  await writeMedia(display, hit.bytes)
  return prisma.render.update({
    where: { id: row.id },
    data: { imagePath: clean, displayPath: display },
  })
}

async function executePrepared(
  prepared: PreparedRender,
  aborted?: () => Promise<boolean>,
  onStage?: (stage: "generating" | "checking" | "applying" | "saving") => void | Promise<void>,
) {
  if (prepared.cached) {
    try {
      await assertRenderOutput(prepared.cached.bytes, prepared.cached.width, prepared.cached.height)
    } catch (error) {
      if (!(error instanceof RenderOutputError)) throw error
      prepared.cached = null
    }
  }
  if (prepared.cached) {
    const saved = await writeCachedRender(prepared)
    if (prepared.charge.source === "guest" && prepared.input.guestId) {
      await finishGuestRender(prepared.input.guestId, saved.id)
    }
    const credits = await creditSnapshot(prepared.input.deviceId, prepared.input.userId)
    const render = toDto(saved)
    return { render, variants: [render], credits, providerProduced: false }
  }
  const { input, charge: entitled, product: part, upload: photo, parent, options, logo, prior } = prepared
  const source = await readMedia(photo.path)
  const started = Date.now()
  const watermark = entitled.watermark
  let storedCache = false

  async function persistOne() {
    if (await aborted?.()) throw new JobError(504, "render_timeout", UNFINISHED_RENDER)
    const produced = await withHdFallback(prepared.requestedHd, async (hd) => {
      let outputAttempt = 0
      while (true) {
        outputAttempt += 1
        try {
          const result = await runEditPipeline({
            image: source,
            product: part,
            options,
            priorLabels: prior,
            watermark,
            hd,
            logo,
            onStage,
          })
          const rawMeta = await sharp(result.raw).metadata()
          await assertRenderOutput(result.raw, rawMeta.width!, rawMeta.height!)
          await assertRenderOutput(result.clean, result.width, result.height)
          await assertRenderOutput(result.display, result.width, result.height)
          return result
        } catch (error) {
          if (!(error instanceof RenderOutputError) || outputAttempt >= 2) throw error
        }
      }
    }, aborted)
    if (produced.fellBack) prepared.outputTier = renderOutput(false).tier
    const result = produced.value
    if (await aborted?.()) throw new JobError(504, "render_timeout", UNFINISHED_RENDER)
    const clean = result.clean
    const display = result.display
    result.raw = Buffer.alloc(0)
    result.clean = Buffer.alloc(0)
    result.display = Buffer.alloc(0)
    const row = await prisma.render.create({
      data: {
        deviceId: input.deviceId,
        userId: input.userId,
        uploadId: photo.id,
        parentRenderId: parent?.id,
        category: part.category,
        productId: part.id,
        label: productTitle(part),
        optionLabel: optionLabel(part, options),
        optionsJson: JSON.stringify(input.vehicle ? { ...options, _vehicle: input.vehicle } : options),
        prompt: result.prompt,
        provider: result.provider,
        model: result.model,
        demo: result.demo,
        costUsd: result.costUsd,
        qaJson: JSON.stringify(result.qa),
        attempts: result.attempts,
        watermarked: watermark,
        imagePath: "pending",
        displayPath: "pending",
        entitlement: entitled.source,
        commercial: entitled.commercial,
        outputTier: prepared.outputTier,
        shopSlug: input.shopSlug,
        carLabel: input.carLabel?.slice(0, 80) || null,
        title: (input.carLabel?.trim() || productTitle(part)).slice(0, 80),
        photoKind: photo.kind,
        sharePublic: input.sharePublic === true ? true : null,
      },
    })
    const cleanPath = renderPath(row.id, "clean")
    const displayPath = renderPath(row.id, "display")
    await onStage?.("saving")
    noteMemory("saving")
    await writeMedia(cleanPath, clean)
    await writeMedia(displayPath, display)
    if (!storedCache && prepared.cacheKey && prepared.cacheTier === prepared.outputTier) {
      storedCache = true
      await saveRenderCache({
        cacheKey: prepared.cacheKey,
        bytes: clean,
        width: result.width,
        height: result.height,
        provider: result.provider,
        model: result.model,
        demo: result.demo,
      })
    }
    const saved = await prisma.render.update({
      where: { id: row.id },
      data: { imagePath: cleanPath, displayPath: displayPath },
    })
    logRenderCost({
      renderId: saved.id,
      provider: result.provider,
      model: result.model,
      demo: result.demo,
      costUsd: result.costUsd,
      attempts: result.attempts,
      ms: Date.now() - started,
      qa: result.qa,
      category: part.category,
      productId: part.id,
      watermarked: watermark,
      outputTier: prepared.outputTier,
      quality: entitled.hd ? "high" : "medium",
      longEdge: entitled.hd ? 1536 : 1024,
      usage: result.calls.map((call) => ({
        attempt: call.attempt,
        costUsd: call.costUsd,
        tokens: openaiUsageTokens(call.usage),
      })),
    })
    return saved
  }

  const saved = await withRenderSlot(entitled.priority, async () => {
    const settled = await settleVariants(entitled.variants, persistOne)
    for (const error of settled.errors) {
      console.error(
        JSON.stringify({
          event: "variant_failed",
          kept: settled.rows[0]?.id,
          message: error instanceof Error ? error.message : String(error),
        }),
      )
    }
    if (settled.rows.length > 1) {
      const primary = settled.rows[0]
      await prisma.render.updateMany({
        where: { id: { in: settled.rows.slice(1).map((row) => row.id) } },
        data: { variantOfId: primary.id },
      })
    }
    return settled.rows
  })
  noteMemory("done")
  console.log(JSON.stringify({ event: "render_memory_peak", peakRss: peakRenderRss(), variants: saved.length }))
  if (entitled.source === "guest" && input.guestId && saved[0]) {
    await finishGuestRender(input.guestId, saved[0].id)
  }
  if (input.userId) {
    try {
      await settleUserReferral(input.userId, input.deviceId)
    } catch (error) {
      console.error(
        JSON.stringify({
          event: "referral_settle_failed",
          message: error instanceof Error ? error.message : String(error),
        }),
      )
    }
  }
  const credits = await creditSnapshot(input.deviceId, input.userId)
  const variants = saved.map((row) => toDto(row))
  return { render: variants[0], variants, credits, providerProduced: true }
}

async function chainLabels(id: string) {
  const labels: string[] = []
  let current: string | null = id
  for (let i = 0; i < 6 && current; i++) {
    const row: { label: string; optionLabel: string; parentRenderId: string | null } | null =
      await prisma.render.findUnique({
        where: { id: current },
        select: { label: true, optionLabel: true, parentRenderId: true },
      })
    if (!row) break
    labels.push(row.optionLabel ? `${row.label} (${row.optionLabel})` : row.label)
    current = row.parentRenderId
  }
  return labels.reverse()
}

function readStoredOptions(raw: string): { options: RenderOptions; vehicle: AffiliateVehicle | null } {
  try {
    const parsed = JSON.parse(raw) as RenderOptions & { _vehicle?: AffiliateVehicle }
    const vehicle = parsed._vehicle && typeof parsed._vehicle === "object" ? parsed._vehicle : null
    const options = { ...parsed }
    delete options._vehicle
    return { options, vehicle }
  } catch {
    return { options: {}, vehicle: null }
  }
}

export function toDto(row: {
  id: string
  category: string
  productId: string
  label: string
  optionLabel: string
  demo: boolean
  watermarked: boolean
  provider: string
  model: string
  costUsd: number
  attempts: number
  qaJson: string
  shareToken: string | null
  createdAt: Date
  carLabel: string | null
  shopSlug: string | null
  parentRenderId: string | null
  uploadId: string
  optionsJson: string
  outputTier?: string | null
}) {
  const product = getProduct(row.productId)
  const stored = readStoredOptions(row.optionsJson)
  return {
    id: row.id,
    category: row.category,
    productId: row.productId,
    label: row.label,
    optionLabel: row.optionLabel,
    demo: row.demo,
    watermarked: row.watermarked,
    provider: row.provider,
    model: row.model,
    costUsd: row.costUsd,
    attempts: row.attempts,
    qa: JSON.parse(row.qaJson) as { inside: number; outside: number; retried: boolean; passed: boolean },
    shareToken: row.shareToken,
    imageUrl: `/api/media/${row.id}`,
    beforeUrl: row.parentRenderId ? `/api/media/${row.parentRenderId}` : `/api/uploads/${row.uploadId}`,
    originalUrl: `/api/uploads/${row.uploadId}`,
    createdAt: row.createdAt.toISOString(),
    carLabel: row.carLabel,
    shopSlug: row.shopSlug,
    parentRenderId: row.parentRenderId,
    uploadId: row.uploadId,
    links: product ? affiliateLinks(product, stored.options, stored.vehicle) : [],
    phase: product?.phase ?? 1,
    priceNote: product?.priceNote ?? null,
    about: product?.about ?? "",
    outputTier: row.outputTier === "hd" ? "hd" : row.outputTier === "phone" ? "phone" : null,
  }
}

export async function shareRender(id: string, deviceId: string, userId?: string | null) {
  const row = await prisma.render.findFirst({
    where: {
      id,
      OR: userId ? [{ deviceId }, { userId }] : [{ deviceId }],
    },
  })
  if (!row) throw new JobError(404, "missing_render", "That render is not on this account.")
  const shareToken = row.shareToken || randomBytes(18).toString("base64url")
  const saved = await prisma.render.update({ where: { id }, data: { shareToken } })
  return toDto(saved)
}
