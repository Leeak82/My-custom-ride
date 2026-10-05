import crypto from "crypto"
import fs from "fs"
import sharp from "sharp"
import { afterEach, describe, expect, it } from "vitest"
import { creditSnapshot, refundCharge } from "@/lib/billing"
import { prisma } from "@/lib/db"
import { RENDER_DEADLINE_MS } from "@/lib/render-progress"
import { enqueueRender, expireStaleRenderJobs, readRenderJob, saveUpload, waitForRenderJob } from "@/lib/render-job"
import { getProduct, normalizeOptions } from "@/lib/catalog"
import { photoHash, renderCacheKey, saveRenderCache } from "@/lib/render-cache"
import { readMedia } from "@/lib/media"
import { refundStrandedRenderCredits } from "@/lib/stranded-credit"

async function fixture(label: string) {
  const deviceId = crypto.randomUUID()
  await prisma.device.create({ data: { id: deviceId } })
  const user = await prisma.user.create({ data: { email: `${label}-${deviceId}@example.com` } })
  const image = await sharp({
    create: { width: 640, height: 480, channels: 3, background: { r: 40, g: 40, b: 40 } },
  })
    .jpeg()
    .toBuffer()
  const upload = await saveUpload({
    deviceId,
    userId: user.id,
    bytes: image,
    mime: "image/jpeg",
    kind: "exterior",
    ip: `job-${deviceId}`,
  })
  return { deviceId, user, upload }
}

describe("render jobs", () => {
  const files: string[] = []
  const guestClaims: string[] = []

  afterEach(async () => {
    for (const id of guestClaims.splice(0)) await prisma.guestClaim.deleteMany({ where: { id } })
    for (const file of files.splice(0)) fs.rmSync(file, { force: true })
  })

  it("finishes a job without a second charge when the same request is repeated", async () => {
    const { deviceId, user, upload } = await fixture("job")
    const requestId = crypto.randomUUID()
    const first = await enqueueRender({
      deviceId,
      userId: user.id,
      uploadId: upload.id,
      productId: "enkei-rpf1",
      options: { finish: "Gold", size: "17x9" },
      ip: `job-render-${deviceId}`,
      clientRequestId: requestId,
    })
    const second = await enqueueRender({
      deviceId,
      userId: user.id,
      uploadId: upload.id,
      productId: "enkei-rpf1",
      options: { finish: "Gold", size: "17x9" },
      ip: `job-render-again-${deviceId}`,
      clientRequestId: requestId,
    })
    expect(second.id).toBe(first.id)
    await waitForRenderJob(first.id)
    const done = await readRenderJob(first.id, { deviceId, userId: user.id })
    expect(done.status).toBe("done")
    expect(done.refunded).toBe(false)
    const result = done.result as { render: { id: string } }
    expect(result.render.id).toBeTruthy()
    const stored = await prisma.render.findUnique({ where: { id: result.render.id } })
    expect(stored?.userId).toBe(user.id)
    if (stored) files.push(stored.imagePath, stored.displayPath)
    const credits = await creditSnapshot(deviceId, user.id)
    expect(credits.introRemaining).toBe(3)
  })

  it("charges a shared cache once, then does not charge the user's own identical cache hit", async () => {
    const { deviceId, user, upload } = await fixture("cached-gates")
    const options = normalizeOptions(getProduct("enkei-rpf1")!, { finish: "Gold", size: "17x9" })
    const bytes = await readMedia(upload.path)
    await saveRenderCache({
      cacheKey: renderCacheKey({ photoHash: photoHash(bytes), productId: "enkei-rpf1", options, tier: "phone", photoKind: "exterior" }),
      bytes, width: 640, height: 480, provider: "demo", model: "cached-test", demo: true,
    })
    await prisma.user.update({ where: { id: user.id }, data: { introUsed: 3 } })
    const request = { deviceId, userId: user.id, uploadId: upload.id, productId: "enkei-rpf1", options, ip: `cached-${deviceId}` }
    const job = await enqueueRender({ ...request, clientRequestId: crypto.randomUUID() })
    await waitForRenderJob(job.id)
    const done = await readRenderJob(job.id, { deviceId, userId: user.id })
    expect(done.status).toBe("done")
    expect((await creditSnapshot(deviceId, user.id)).introRemaining).toBe(0)
    const repeat = await enqueueRender({ ...request, clientRequestId: crypto.randomUUID() })
    await waitForRenderJob(repeat.id)
    expect((await readRenderJob(repeat.id, { deviceId, userId: user.id })).status).toBe("done")
    expect((await creditSnapshot(deviceId, user.id)).introRemaining).toBe(0)
  })

  it("charges a signed-in three-mod build only once", async () => {
    const { deviceId, user, upload } = await fixture("three-mod-stack")
    let parentRenderId: string | null = null
    for (const productId of ["fox-2-lift", "enkei-rpf1", "3m-2080-m12"]) {
      const previousParentId = parentRenderId
      const job = await enqueueRender({ deviceId, userId: user.id, uploadId: upload.id, productId, parentRenderId, ip: `stack-${deviceId}`, clientRequestId: crypto.randomUUID() })
      await waitForRenderJob(job.id)
      const done = await readRenderJob(job.id, { deviceId, userId: user.id })
      expect(done.status).toBe("done")
      const rendered = (done.result as { render: { id: string; beforeUrl: string; originalUrl: string } }).render
      expect(rendered.originalUrl).toBe(`/api/uploads/${upload.id}`)
      expect(rendered.beforeUrl).toBe(previousParentId ? `/api/media/${previousParentId}` : `/api/uploads/${upload.id}`)
      parentRenderId = rendered.id
      const stored = await prisma.render.findUnique({ where: { id: parentRenderId } })
      if (stored) files.push(stored.imagePath, stored.displayPath)
    }
    expect((await creditSnapshot(deviceId, user.id)).introRemaining).toBe(3)
    await refundCharge({ source: "stack", deviceId, userId: user.id })
    expect((await creditSnapshot(deviceId, user.id)).introRemaining).toBe(3)
  })

  it("caps one charged root at four logical renders across sibling branches", async () => {
    const { deviceId, user, upload } = await fixture("sibling-stack-cap")
    // Root and siblings must differ visibly from the root photo, or the demo edit fails no_visible_change.
    const rootJob = await enqueueRender({ deviceId, userId: user.id, uploadId: upload.id, productId: "3m-2080-g10", ip: `siblings-${deviceId}`, clientRequestId: crypto.randomUUID() })
    await waitForRenderJob(rootJob.id)
    const rootDone = await readRenderJob(rootJob.id, { deviceId, userId: user.id })
    expect(rootDone.status).toBe("done")
    const rootId = (rootDone.result as { render: { id: string } }).render.id
    expect((await creditSnapshot(deviceId, user.id)).introRemaining).toBe(3)

    const siblingProducts = ["3m-2080-g12", "3m-2080-g13", "3m-2080-g54", "3m-2080-g83", "3m-2080-m12", "3m-2080-cfs12"]
    const remaining: number[] = []
    for (const productId of siblingProducts) {
      const job = await enqueueRender({ deviceId, userId: user.id, uploadId: upload.id, productId, parentRenderId: rootId, ip: `siblings-${deviceId}`, clientRequestId: crypto.randomUUID() })
      await waitForRenderJob(job.id)
      const done = await readRenderJob(job.id, { deviceId, userId: user.id })
      expect(done.status).toBe("done")
      remaining.push((await creditSnapshot(deviceId, user.id)).introRemaining)
      const renderId = (done.result as { render: { id: string } }).render.id
      const stored = await prisma.render.findUnique({ where: { id: renderId } })
      if (stored) files.push(stored.imagePath, stored.displayPath)
    }
    expect(remaining).toEqual([3, 3, 3, 2, 1, 0])
  })

  it("reserves stack slots atomically when siblings are requested in parallel", async () => {
    const { deviceId, user, upload } = await fixture("parallel-stack")
    const rootJob = await enqueueRender({ deviceId, userId: user.id, uploadId: upload.id, productId: "3m-2080-g10", ip: `parallel-${deviceId}`, clientRequestId: crypto.randomUUID() })
    await waitForRenderJob(rootJob.id)
    const rootId = ((await readRenderJob(rootJob.id, { deviceId, userId: user.id })).result as { render: { id: string } }).render.id
    expect((await creditSnapshot(deviceId, user.id)).introRemaining).toBe(3)
    const products = ["3m-2080-g12", "3m-2080-g13", "3m-2080-g54", "3m-2080-g83", "3m-2080-m12", "3m-2080-cfs12"]
    const jobs = await Promise.all(products.map((productId) => enqueueRender({ deviceId, userId: user.id, uploadId: upload.id, productId, parentRenderId: rootId, ip: `parallel-${deviceId}`, clientRequestId: crypto.randomUUID() })))
    for (const job of jobs) await waitForRenderJob(job.id)
    for (const job of jobs) expect((await readRenderJob(job.id, { deviceId, userId: user.id })).status).toBe("done")
    const rows = await prisma.renderJob.findMany({ where: { id: { in: jobs.map((job) => job.id) } }, select: { chargeSource: true } })
    const sources = rows.map((row) => row.chargeSource)
    console.log(JSON.stringify({ event: "parallel_stack_test", sources, introRemaining: (await creditSnapshot(deviceId, user.id)).introRemaining }))
    expect(sources.filter((source) => source === "stack")).toHaveLength(3)
    expect(sources.filter((source) => source === "intro")).toHaveLength(3)
    expect((await creditSnapshot(deviceId, user.id)).introRemaining).toBe(0)
    expect((await prisma.render.findUnique({ where: { id: rootId } }))?.stackUsed).toBe(3)
    for (const row of await prisma.render.findMany({ where: { parentRenderId: rootId } })) files.push(row.imagePath, row.displayPath)
  })

  it("releases the stack slot when a stacked mod fails, so the next mod is still free", async () => {
    const { deviceId, user, upload } = await fixture("stack-release")
    const rootJob = await enqueueRender({ deviceId, userId: user.id, uploadId: upload.id, productId: "3m-2080-g12", ip: `release-${deviceId}`, clientRequestId: crypto.randomUUID() })
    await waitForRenderJob(rootJob.id)
    const rootId = ((await readRenderJob(rootJob.id, { deviceId, userId: user.id })).result as { render: { id: string } }).render.id
    // Matte black over gloss black makes no visible change in the demo provider, so this stacked mod fails.
    const failing = await enqueueRender({ deviceId, userId: user.id, uploadId: upload.id, productId: "3m-2080-m12", parentRenderId: rootId, ip: `release-${deviceId}`, clientRequestId: crypto.randomUUID() })
    await waitForRenderJob(failing.id)
    const failed = await readRenderJob(failing.id, { deviceId, userId: user.id })
    expect(failed.status).toBe("failed")
    const failedRow = await prisma.renderJob.findUnique({ where: { id: failing.id } })
    expect(failedRow?.chargeSource).toBe("stack")
    expect(failedRow?.stackRootId).toBe(rootId)
    expect(failedRow?.refunded).toBe(true)
    expect((await prisma.render.findUnique({ where: { id: rootId } }))?.stackUsed).toBe(0)
    const next = await enqueueRender({ deviceId, userId: user.id, uploadId: upload.id, productId: "3m-2080-g10", parentRenderId: rootId, ip: `release-${deviceId}`, clientRequestId: crypto.randomUUID() })
    await waitForRenderJob(next.id)
    expect((await readRenderJob(next.id, { deviceId, userId: user.id })).status).toBe("done")
    expect((await prisma.renderJob.findUnique({ where: { id: next.id } }))?.chargeSource).toBe("stack")
    expect((await creditSnapshot(deviceId, user.id)).introRemaining).toBe(3)
    for (const row of await prisma.render.findMany({ where: { OR: [{ id: rootId }, { parentRenderId: rootId }] } })) files.push(row.imagePath, row.displayPath)
  })

  it("counts a cached guest result and requires login for the next request", async () => {
    const { deviceId, upload } = await fixture("cached-guest")
    const guestId = crypto.randomUUID()
    guestClaims.push(guestId)
    const options = normalizeOptions(getProduct("enkei-rpf1")!, { finish: "Gold", size: "17x9" })
    const bytes = await readMedia(upload.path)
    await saveRenderCache({
      cacheKey: renderCacheKey({ photoHash: photoHash(bytes), productId: "enkei-rpf1", options, tier: "phone", photoKind: "exterior" }),
      bytes, width: 640, height: 480, provider: "demo", model: "cached-guest", demo: true,
    })
    const request = { deviceId, userId: null, guestId, uploadId: upload.id, productId: "enkei-rpf1", options, ip: `guest-${deviceId}` }
    const job = await enqueueRender({ ...request, clientRequestId: crypto.randomUUID() })
    await waitForRenderJob(job.id)
    expect((await readRenderJob(job.id, { deviceId, userId: null })).status).toBe("done")
    expect((await prisma.guestClaim.findUnique({ where: { id: guestId } }))?.status).toBe("saved")
    await expect(enqueueRender({ ...request, clientRequestId: crypto.randomUUID() })).rejects.toMatchObject({ code: "guest_used" })
  })

  it("refunds a render that was still running when the process stopped", async () => {
    const { deviceId, user, upload } = await fixture("stale")
    await prisma.user.update({ where: { id: user.id }, data: { introUsed: 1 } })
    const job = await prisma.renderJob.create({
      data: {
        deviceId,
        userId: user.id,
        status: "running",
        stage: "building",
        uploadId: upload.id,
        productId: "enkei-rpf1",
        chargeSource: "intro",
        startedAt: new Date(Date.now() - RENDER_DEADLINE_MS - 1000),
      },
    })
    expect(await expireStaleRenderJobs()).toBe(1)
    const failed = await prisma.renderJob.findUnique({ where: { id: job.id } })
    expect(failed?.status).toBe("failed")
    expect(failed?.refunded).toBe(true)
    expect(failed?.error).toBe("That render didn't finish. Try again")
    const credits = await creditSnapshot(deviceId, user.id)
    expect(credits.introRemaining).toBe(4)
    expect(await expireStaleRenderJobs()).toBe(0)
  })

  it("returns the credit for an upload that was charged and never saved", async () => {
    const { user, upload } = await fixture("stranded")
    await prisma.user.update({ where: { id: user.id }, data: { introUsed: 1 } })
    await prisma.upload.update({
      where: { id: upload.id },
      data: { createdAt: new Date("2026-10-02T01:20:00.000Z") },
    })
    const window = {
      now: new Date("2026-10-02T02:00:00.000Z"),
      start: new Date("2026-10-02T01:15:00.000Z"),
      end: new Date("2026-10-02T01:25:00.000Z"),
    }
    const once = await refundStrandedRenderCredits(window)
    expect(once).toEqual([{ userId: user.id, source: "intro" }])
    const again = await refundStrandedRenderCredits(window)
    expect(again).toEqual([])
    const saved = await prisma.user.findUnique({ where: { id: user.id } })
    expect(saved?.introUsed).toBe(0)
  })
})
