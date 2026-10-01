import fs from "fs"
import { randomBytes } from "crypto"
import {
  getProduct,
  normalizeOptions,
  optionLabel,
  photoKindFor,
  productTitle,
  type PhotoKind,
  type RenderOptions,
} from "@/lib/catalog"
import { affiliateLinks, type AffiliateVehicle } from "@/lib/affiliates"
import { chooseProvider } from "@/lib/ai/providers"
import { logRenderCost, runEditPipeline } from "@/lib/ai/pipeline"
import { NoVisibleChangeError } from "@/lib/visible"
import { settleVariants } from "@/lib/render-variants"
import { chargeForRender, creditSnapshot, refundCharge } from "@/lib/billing"
import { settleUserReferral } from "@/lib/referrals"
import { prisma } from "@/lib/db"
import { equalsFold } from "@/lib/database-url"
import { renderPath, uploadPath } from "@/lib/paths"
import { hitRateLimit } from "@/lib/rate-limit"
import { normalizePhoto } from "@/lib/images"
import { calipersHidden, looksHeadOn } from "@/lib/framing"
import { validateUploadMeta } from "@/lib/uploads"
import { HD_EDGE } from "@/lib/plans"
import { withRenderSlot } from "@/lib/render-slot"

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
    normalized = await normalizePhoto(input.bytes, HD_EDGE)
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
  fs.writeFileSync(file, normalized.jpeg)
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

export async function createRender(input: {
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
  ip: string
}) {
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
  if (!input.userId) {
    throw new JobError(
      401,
      "auth_required",
      "Sign in to render. The first five renders include every feature, and the saved file is not watermarked.",
    )
  }

  const options = normalizeOptions(product, input.options)
  if (product.category === "fleet") {
    const snap = await creditSnapshot(input.deviceId, input.userId)
    if (!snap.logo) {
      throw new JobError(
        403,
        "plan_required",
        "Logo and fleet wraps are included with Business and with the five renders after sign-in.",
      )
    }
  }

  const charge = await chargeForRender({
    deviceId: input.deviceId,
    userId: input.userId,
    demo: choice.demo,
  })
  if (charge.source === "none") {
    const snap = input.userId ? await creditSnapshot(input.deviceId, input.userId) : null
    const capped = Boolean(snap && snap.introRemaining > 0)
    throw new JobError(
      charge.code === "auth_required" ? 401 : 402,
      charge.code,
      charge.code === "auth_required"
        ? "Sign in to render. The first five renders include every feature, and the saved file is not watermarked."
        : capped
          ? "Today's free renders are full. A plan or a $4.99 top-up still works. Driver is $9.99 a month, Pro is $19.99, and Business is $49."
          : "Those five renders are used. Driver is $9.99 a month, Pro is $19.99, and Business is $49. Annual is about two months free. A $4.99 top-up adds 25 renders.",
    )
  }
  const entitled = charge
  if (product.category === "fleet" && !entitled.logo) {
    await refundCharge({ source: entitled.source, deviceId: input.deviceId, userId: input.userId })
    throw new JobError(
      403,
      "plan_required",
      "Logo and fleet wraps are included with Business and with the five renders after sign-in.",
    )
  }

  let logo: { png: Buffer; placement: string; lines: string[] } | undefined
  if (product.category === "fleet") {
    if (!options.logoId) {
      await refundCharge({ source: entitled.source, deviceId: input.deviceId, userId: input.userId })
      throw new JobError(400, "missing_logo", "Upload a PNG or SVG logo first.")
    }
    const asset = await prisma.logoAsset.findFirst({
      where: { id: options.logoId, deviceId: input.deviceId },
    })
    if (!asset || !fs.existsSync(asset.path)) {
      await refundCharge({ source: entitled.source, deviceId: input.deviceId, userId: input.userId })
      throw new JobError(404, "missing_logo", "Upload the logo again.")
    }
    logo = {
      png: fs.readFileSync(asset.path),
      placement: options.placement || "doors",
      lines: [options.company, options.phone, options.website].filter((line): line is string => Boolean(line)),
    }
  }
  const prior = parent ? await chainLabels(parent.id) : []
  const photo = upload
  const part = product
  const watermark = entitled.watermark
  const source = fs.readFileSync(parent ? parent.imagePath : photo.path)
  const started = Date.now()
  const variantCount = entitled.variants

  async function persistOne() {
    const result = await runEditPipeline({
      image: source,
      product: part,
      options,
      priorLabels: prior,
      watermark,
      maxEdge: entitled.hd ? HD_EDGE : undefined,
      logo,
    })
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
        shopSlug: input.shopSlug,
        carLabel: input.carLabel?.slice(0, 80) || null,
        title: (input.carLabel?.trim() || productTitle(part)).slice(0, 80),
        photoKind: photo.kind,
      },
    })
    const clean = renderPath(row.id, "clean")
    const display = renderPath(row.id, "display")
    fs.writeFileSync(clean, result.clean)
    fs.writeFileSync(display, result.display)
    const saved = await prisma.render.update({
      where: { id: row.id },
      data: { imagePath: clean, displayPath: display },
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
    })
    return saved
  }

  try {
    const saved = await withRenderSlot(charge.priority, async () => {
      const settled = await settleVariants(variantCount, persistOne)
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
    return { render: variants[0], variants, credits }
  } catch (error) {
    await refundCharge({ source: charge.source, deviceId: input.deviceId, userId: input.userId })
    if (error instanceof JobError) throw error
    if (error instanceof NoVisibleChangeError) {
      throw new JobError(422, "no_visible_change", "That edit did not change the photo, so the render was not charged.")
    }
    console.error(JSON.stringify({ event: "render_failed", message: error instanceof Error ? error.message : String(error) }))
    throw new JobError(502, "render_failed", "The edit failed and the render was returned. Try once more.")
  }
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
