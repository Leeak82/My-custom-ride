import crypto from "crypto"
import fs from "fs"
import sharp from "sharp"
import { afterEach, describe, expect, it, vi } from "vitest"
import { creditSnapshot } from "@/lib/billing"
import { prisma } from "@/lib/db"
import { enqueueRender, readRenderJob, saveUpload, waitForRenderJob } from "@/lib/render-job"
import { parseStudioDraft, serializeStudioDraft } from "@/lib/studio-draft"
import { modsIncludedInRender } from "@/lib/studio-flow"

async function fixture(label: string) {
  const deviceId = crypto.randomUUID()
  await prisma.device.create({ data: { id: deviceId } })
  const user = await prisma.user.create({ data: { email: `${label}-${deviceId}@example.com` } })
  const image = await sharp({ create: { width: 640, height: 480, channels: 3, background: { r: 40, g: 40, b: 40 } } }).jpeg().toBuffer()
  const upload = await saveUpload({ deviceId, userId: user.id, bytes: image, mime: "image/jpeg", kind: "exterior", ip: `rel-${deviceId}` })
  return { deviceId, user, upload }
}

describe("render allowance", () => {
  const files: string[] = []
  const guestClaims: string[] = []

  afterEach(async () => {
    for (const id of guestClaims.splice(0)) await prisma.guestClaim.deleteMany({ where: { id } })
    for (const file of files.splice(0)) fs.rmSync(file, { force: true })
  })

  it("returns the credit when a render fails, and repeating that request does not charge again", async () => {
    const { deviceId, user, upload } = await fixture("credit-retry")
    await prisma.device.update({ where: { id: deviceId }, data: { analyticsOptIn: true } })
    const before = await prisma.analyticsEvent.count({ where: { name: "render_succeeded", propsJson: { contains: "enkei-rpf1" } } })
    const requestId = crypto.randomUUID()
    const failed = {
      deviceId,
      userId: user.id,
      uploadId: upload.id,
      productId: "fleet-doors",
      options: {},
      ip: `credit-fail-${deviceId}`,
      clientRequestId: requestId,
    }
    await expect(enqueueRender(failed)).rejects.toMatchObject({ code: "missing_logo" })
    expect((await creditSnapshot(deviceId, user.id)).introRemaining).toBe(4)
    const replay = await enqueueRender({ ...failed, ip: `credit-replay-${deviceId}` })
    expect(replay.status).toBe("failed")
    expect((await creditSnapshot(deviceId, user.id)).introRemaining).toBe(4)
    const job = await enqueueRender({
      deviceId,
      userId: user.id,
      uploadId: upload.id,
      productId: "enkei-rpf1",
      options: { finish: "Gold", size: "17x9" },
      ip: `credit-ok-${deviceId}`,
      clientRequestId: crypto.randomUUID(),
    })
    await waitForRenderJob(job.id)
    const done = await readRenderJob(job.id, { deviceId, userId: user.id })
    expect(done.status).toBe("done")
    expect((await creditSnapshot(deviceId, user.id)).introRemaining).toBe(3)
    const stored = await prisma.render.findUnique({ where: { id: (done.result as { render: { id: string } }).render.id } })
    if (stored) files.push(stored.imagePath, stored.displayPath)
    expect(await prisma.analyticsEvent.count({ where: { name: "render_succeeded", propsJson: { contains: "enkei-rpf1" } } })).toBe(before + 1)
    const event = await prisma.analyticsEvent.findFirst({
      where: { name: "render_succeeded", propsJson: { contains: "enkei-rpf1" } },
      orderBy: { createdAt: "desc" },
    })
    expect(event?.propsJson).toBe(JSON.stringify({ category: "wheels", part: "enkei-rpf1" }))
  })

  it("gives a failed guest render back so the one free render is still available", async () => {
    const { deviceId, upload } = await fixture("guest-retry")
    const guestId = crypto.randomUUID()
    guestClaims.push(guestId)
    const requestId = crypto.randomUUID()
    vi.spyOn(prisma.renderJob, "update").mockRejectedValueOnce(new Error("Can't reach database server"))
    await expect(
      enqueueRender({
        deviceId,
        userId: null,
        guestId,
        uploadId: upload.id,
        productId: "enkei-rpf1",
        options: { finish: "Gold", size: "17x9" },
        ip: `guest-fail-${deviceId}`,
        clientRequestId: requestId,
      }),
    ).rejects.toMatchObject({ code: "render_failed" })
    expect((await prisma.guestClaim.findUnique({ where: { id: guestId } }))?.status).toBe("released")
    const failedRow = await prisma.renderJob.findFirst({ where: { clientRequestId: requestId } })
    expect(failedRow?.status).toBe("failed")
    expect(failedRow?.refunded).toBe(true)
    const replay = await enqueueRender({
      deviceId,
      userId: null,
      guestId,
      uploadId: upload.id,
      productId: "enkei-rpf1",
      options: { finish: "Gold", size: "17x9" },
      ip: `guest-replay-${deviceId}`,
      clientRequestId: requestId,
    })
    expect(replay.id).toBe(failedRow?.id)
    expect((await prisma.guestClaim.findUnique({ where: { id: guestId } }))?.status).toBe("released")
    const job = await enqueueRender({
      deviceId,
      userId: null,
      guestId,
      uploadId: upload.id,
      productId: "enkei-rpf1",
      options: { finish: "Gold", size: "17x9" },
      ip: `guest-ok-${deviceId}`,
      clientRequestId: crypto.randomUUID(),
    })
    await waitForRenderJob(job.id)
    const done = await readRenderJob(job.id, { deviceId, userId: null })
    expect(done.status).toBe("done")
    expect((await prisma.guestClaim.findUnique({ where: { id: guestId } }))?.status).toBe("saved")
    await expect(
      enqueueRender({
        deviceId,
        userId: null,
        guestId,
        uploadId: upload.id,
        productId: "3m-2080-g12",
        ip: `guest-extra-${deviceId}`,
        clientRequestId: crypto.randomUUID(),
      }),
    ).rejects.toMatchObject({ code: "guest_used" })
    const stored = await prisma.render.findUnique({ where: { id: (done.result as { render: { id: string } }).render.id } })
    if (stored) files.push(stored.imagePath, stored.displayPath)
  })
})

describe("render mod cap", () => {
  it("uses only the first four catalog mods, stance and wheels first", () => {
    const mods = [
      { product: { id: "wrap", category: "wrap" } },
      { product: { id: "paint", category: "paint" } },
      { product: { id: "wheels", category: "wheels" } },
      { product: { id: "tint", category: "tint" } },
      { product: { id: "stance", category: "stance" } },
      { product: { id: "shop", category: "lights", shopItemId: "row" } },
      { product: { id: "decal", category: "decal" } },
    ]
    expect(modsIncludedInRender(mods).map((mod) => mod.product.id)).toEqual(["stance", "wheels", "wrap", "paint"])
  })
})

describe("studio draft recovery", () => {
  it("round-trips the photo, vehicle, and mods, and drops an unknown part", () => {
    const raw = serializeStudioDraft({
      step: 3,
      kind: "exterior",
      upload: { id: "upl", url: "/api/uploads/upl", kind: "exterior", width: 800, height: 600 },
      vehicle: { year: 2018, make: "Honda", model: "Civic", trim: "LX", class: "car" },
      vehicleConfirmed: true,
      fields: { year: "2018", make: "Honda", model: "Civic", trim: "LX" },
      mods: [
        { productId: "rays-ce28n", options: { finish: "Bronze", size: "17x8" } },
        { productId: "not-a-real-part", options: { finish: "Gold" } },
      ],
      carLabel: "2018 Honda Civic",
      photoNote: "x".repeat(400),
    })
    const saved = parseStudioDraft(raw)
    expect(saved?.step).toBe(3)
    expect(saved?.upload.url).toBe("/api/uploads/upl")
    expect(saved?.vehicleConfirmed).toBe(true)
    expect(saved?.vehicle?.model).toBe("Civic")
    expect(saved?.mods.map((mod) => mod.productId)).toEqual(["rays-ce28n"])
    expect(saved?.photoNote).toHaveLength(180)
    expect(parseStudioDraft(serializeStudioDraft(saved!))).toEqual(saved)
    const unconfirmed = parseStudioDraft(JSON.stringify({
      step: 4,
      upload: { id: "upl", url: "/api/uploads/upl", kind: "exterior", width: 1, height: 1 },
      vehicle: { make: " ", model: "" },
      vehicleConfirmed: true,
      mods: [],
    }))
    expect(unconfirmed?.vehicleConfirmed).toBe(false)
    expect(unconfirmed?.step).toBe(1)
  })
})
