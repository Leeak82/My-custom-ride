import crypto from "crypto"
import fs from "fs"
import sharp from "sharp"
import { renderToStaticMarkup } from "react-dom/server"
import { createElement } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { creditSnapshot } from "@/lib/billing"
import { prisma } from "@/lib/db"
import { retryableRenderFailure, STALE_RENDER_MS, UNFINISHED_RENDER } from "@/lib/render-progress"
import { enqueueRender, readRenderJob, recoverInterruptedRenders, saveUpload, waitForRenderJob } from "@/lib/render-job"
import { RenderRetryNotice } from "@/components/studio/render-retry-notice"

async function fixture(label: string) {
  const deviceId = crypto.randomUUID()
  await prisma.device.create({ data: { id: deviceId } })
  const user = await prisma.user.create({ data: { email: `${label}-${deviceId}@example.com` } })
  const image = await sharp({ create: { width: 640, height: 480, channels: 3, background: { r: 40, g: 40, b: 40 } } }).jpeg().toBuffer()
  const upload = await saveUpload({ deviceId, userId: user.id, bytes: image, mime: "image/jpeg", kind: "exterior", ip: `fail-${deviceId}` })
  return { deviceId, user, upload }
}

async function runningJob(input: { deviceId: string; userId: string; uploadId: string; startedAt: Date; heartbeat: Date }) {
  const job = await prisma.renderJob.create({
    data: {
      deviceId: input.deviceId, userId: input.userId, status: "running", stage: "generating",
      uploadId: input.uploadId, productId: "enkei-rpf1", chargeSource: "intro", startedAt: input.startedAt,
    },
  })
  await prisma.renderJob.updateMany({ where: { id: job.id }, data: { updatedAt: input.heartbeat } })
  return job
}

describe("render failure recovery", () => {
  const files: string[] = []
  afterEach(async () => {
    for (const file of files.splice(0)) fs.rmSync(file, { force: true })
  })

  it("fails and refunds a job orphaned for more than 3 minutes when the client polls", async () => {
    // Render log 2026-10-05 05:15 UTC: three renders logged "preparing", then the instance vanished (next boot 05:57).
    const { deviceId, user, upload } = await fixture("orphan")
    await prisma.user.update({ where: { id: user.id }, data: { introUsed: 1 } })
    const fourMinutesAgo = new Date(Date.now() - STALE_RENDER_MS - 60_000)
    const job = await runningJob({ deviceId, userId: user.id, uploadId: upload.id, startedAt: fourMinutesAgo, heartbeat: fourMinutesAgo })
    const polled = await readRenderJob(job.id, { deviceId, userId: user.id })
    expect(polled.status).toBe("failed")
    expect(polled.refunded).toBe(true)
    expect(polled.error).toBe(UNFINISHED_RENDER)
    expect((await creditSnapshot(deviceId, user.id)).introRemaining).toBe(4)
  })

  it("keeps a long render alive while its heartbeat is fresh", async () => {
    const { deviceId, user, upload } = await fixture("alive")
    const job = await runningJob({ deviceId, userId: user.id, uploadId: upload.id, startedAt: new Date(Date.now() - STALE_RENDER_MS - 60_000), heartbeat: new Date() })
    expect((await readRenderJob(job.id, { deviceId, userId: user.id })).status).toBe("running")
    await prisma.renderJob.update({ where: { id: job.id }, data: { status: "failed" } })
  })

  it("startup recovery does not kill a live render on another instance during a deploy", async () => {
    const { deviceId, user, upload } = await fixture("deploy")
    await prisma.user.update({ where: { id: user.id }, data: { introUsed: 1 } })
    const job = await runningJob({ deviceId, userId: user.id, uploadId: upload.id, startedAt: new Date(), heartbeat: new Date() })
    const stale = await runningJob({ deviceId, userId: user.id, uploadId: upload.id, startedAt: new Date(Date.now() - STALE_RENDER_MS - 1000), heartbeat: new Date(Date.now() - STALE_RENDER_MS - 1000) })
    await recoverInterruptedRenders()
    expect((await prisma.renderJob.findUnique({ where: { id: job.id } }))?.status).toBe("running")
    expect((await prisma.renderJob.findUnique({ where: { id: stale.id } }))?.status).toBe("failed")
    await prisma.renderJob.update({ where: { id: job.id }, data: { status: "failed" } })
  })

  it("returns the intro credit when recording the job's charge fails", async () => {
    const { deviceId, user, upload } = await fixture("record-charge")
    // Only the first update (recording chargeSource right after the charge) fails; later calls reach the DB.
    vi.spyOn(prisma.renderJob, "update").mockRejectedValueOnce(new Error("Can't reach database server"))
    await expect(enqueueRender({ deviceId, userId: user.id, uploadId: upload.id, productId: "enkei-rpf1", options: { finish: "Gold", size: "17x9" }, ip: `rec-${deviceId}`, clientRequestId: crypto.randomUUID() })).rejects.toMatchObject({ code: "render_failed" })
    expect((await creditSnapshot(deviceId, user.id)).introRemaining).toBe(4)
    const row = await prisma.renderJob.findFirst({ where: { deviceId } })
    expect(row?.status).toBe("failed")
    expect(row?.refunded).toBe(true)
  })

  it("gives the per-build stack slot back when preparing a stacked mod fails after the reservation", async () => {
    const { deviceId, user, upload } = await fixture("stack-prepare")
    const rootJob = await enqueueRender({ deviceId, userId: user.id, uploadId: upload.id, productId: "3m-2080-g12", ip: `sp-${deviceId}`, clientRequestId: crypto.randomUUID() })
    await waitForRenderJob(rootJob.id)
    const rootId = ((await readRenderJob(rootJob.id, { deviceId, userId: user.id })).result as { render: { id: string } }).render.id
    // The stacked mod reserves a build slot, then the logo lookup hits a DB blip.
    vi.spyOn(prisma.logoAsset, "findFirst").mockRejectedValueOnce(new Error("Can't reach database server"))
    await expect(enqueueRender({ deviceId, userId: user.id, uploadId: upload.id, productId: "fleet-doors", options: { logoId: "logo-missing" }, parentRenderId: rootId, ip: `sp-${deviceId}`, clientRequestId: crypto.randomUUID() })).rejects.toThrow("Can't reach")
    expect(prisma.logoAsset.findFirst).toHaveBeenCalled()
    expect((await prisma.render.findFirst({ where: { id: rootId } }))?.stackUsed).toBe(0)
    for (const row of await prisma.render.findMany({ where: { id: rootId } })) files.push(row.imagePath, row.displayPath)
  })
})

describe("render failure UI", () => {
  it("offers Retry for timeouts, orphaned jobs and QA misses, not for gates the user must act on", () => {
    for (const code of [undefined, "render_timeout", "render_failed", "visual_qa", "bad_render_output", "no_visible_change"]) expect(retryableRenderFailure(code)).toBe(true)
    for (const code of ["auth_required", "payment_required", "guest_used", "provider_unavailable", "wrong_photo"]) expect(retryableRenderFailure(code)).toBe(false)
  })

  it("renders the error message and a Retry button", () => {
    const html = renderToStaticMarkup(createElement(RenderRetryNotice, { message: "That render didn't finish. Try again", onRetry: () => undefined }))
    expect(html).toContain('role="alert"')
    expect(html).toContain("That render didn&#x27;t finish. Try again")
    expect(html).toMatch(/<button[^>]*>Retry<\/button>/)
  })
})
