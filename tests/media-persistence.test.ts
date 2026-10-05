import fs from "fs"
import sharp from "sharp"
import { describe, expect, it, vi } from "vitest"
import { prisma } from "@/lib/db"
import { readMedia, writeMedia } from "@/lib/media"
import { renderPath, uploadPath } from "@/lib/paths"
import { duplicateBuild, deleteBuild } from "@/lib/garage"
import { GET as getAfter, shouldWatermark } from "@/app/api/media/[id]/route"
import { GET as getBefore } from "@/app/api/uploads/[id]/route"

const viewer = vi.hoisted(() => ({ deviceId: "", userId: "" }))
vi.mock("@/lib/actor", () => ({
  getActor: async () => ({ deviceId: viewer.deviceId, user: { id: viewer.userId }, needsDeviceCookie: false }),
}))

async function fixture() {
  const deviceId = crypto.randomUUID()
  const user = await prisma.user.create({ data: { email: `durable-${deviceId}@example.com` } })
  await prisma.device.create({ data: { id: deviceId, userId: user.id } })
  const upload = await prisma.upload.create({
    data: { deviceId, userId: user.id, path: "pending", width: 640, height: 480, mime: "image/jpeg", kind: "exterior" },
  })
  const row = await prisma.render.create({
    data: {
      deviceId, userId: user.id, uploadId: upload.id, category: "wheels", productId: "enkei-rpf1",
      label: "White wheels", optionLabel: "White", optionsJson: "{}", prompt: "test", provider: "demo",
      model: "test", costUsd: 0, qaJson: "{}", attempts: 1, watermarked: false, photoKind: "exterior",
      imagePath: "pending", displayPath: "pending",
    },
  })
  const before = await sharp({ create: { width: 640, height: 480, channels: 3, background: "white" } }).jpeg().toBuffer()
  const after = await sharp({ create: { width: 640, height: 480, channels: 3, background: "green" } }).jpeg().toBuffer()
  const original = uploadPath(upload.id)
  const clean = renderPath(row.id, "clean")
  const display = renderPath(row.id, "display")
  await writeMedia(original, before)
  await writeMedia(clean, after)
  await writeMedia(display, after)
  await prisma.upload.update({ where: { id: upload.id }, data: { path: original } })
  await prisma.render.update({ where: { id: row.id }, data: { imagePath: clean, displayPath: display } })
  for (const file of [original, clean, display]) fs.rmSync(file)
  viewer.deviceId = deviceId
  viewer.userId = user.id
  return { user, upload, row, before, after, original, display }
}

describe("durable saved build images", () => {
  it("serves the exact Before/After JPEG bytes after local files disappear", async () => {
    const f = await fixture()
    const before = await getBefore(new Request(`https://example.com/api/uploads/${f.upload.id}`), { params: Promise.resolve({ id: f.upload.id }) })
    const after = await getAfter(new Request(`https://example.com/api/media/${f.row.id}`), { params: Promise.resolve({ id: f.row.id }) })
    for (const response of [before, after]) {
      expect(response.status).toBe(200)
      expect(response.headers.get("content-type")).toBe("image/jpeg")
    }
    expect(Buffer.from(await before.arrayBuffer())).toEqual(f.before)
    expect(Buffer.from(await after.arrayBuffer())).toEqual(f.after)
    expect(fs.existsSync(f.original)).toBe(false)
    expect(fs.existsSync(f.display)).toBe(false)
    const metadata = await prisma.render.findUnique({ where: { id: f.row.id } })
    expect(metadata).not.toHaveProperty("imageBytes")
    expect(metadata).not.toHaveProperty("displayBytes")
  })

  it("uses the original upload for compare even when the render has a parent", async () => {
    const f = await fixture()
    const child = await prisma.render.create({ data: {
      deviceId: viewer.deviceId, userId: f.user.id, uploadId: f.upload.id, parentRenderId: f.row.id, category: "stance", productId: "fox-2-lift",
      label: "Lift", optionLabel: "Lift", optionsJson: "{}", prompt: "test", provider: "demo", model: "test", costUsd: 0, qaJson: "{}", attempts: 1, watermarked: false, photoKind: "exterior", imagePath: "pending", displayPath: "pending",
    } })
    const blue = await sharp({ create: { width: 640, height: 480, channels: 3, background: "blue" } }).jpeg().toBuffer()
    const clean = renderPath(child.id, "clean"); const display = renderPath(child.id, "display")
    await writeMedia(clean, blue); await writeMedia(display, blue)
    await prisma.render.update({ where: { id: child.id }, data: { imagePath: clean, displayPath: display } })
    const response = await getAfter(new Request(`https://example.com/api/media/${child.id}?download=1&layout=compare`), { params: Promise.resolve({ id: child.id }) })
    expect(response.status).toBe(200)
    const bytes = Buffer.from(await response.arrayBuffer())
    const meta = await sharp(bytes).metadata()
    const left = await sharp(bytes).extract({ left: 0, top: 0, width: Math.floor((meta.width! - 4) / 2), height: meta.height! }).removeAlpha().raw().toBuffer()
    const mean = left.reduce((sum, value) => sum + value, 0) / left.length
    expect(mean).toBeGreaterThan(220)
  })

  async function savedChild(input: { userId: string; uploadId: string; parentRenderId: string; entitlement: string; color: string }) {
    const child = await prisma.render.create({ data: {
      deviceId: viewer.deviceId, userId: input.userId, uploadId: input.uploadId, parentRenderId: input.parentRenderId, category: "wrap", productId: "3m-2080-g13",
      label: "Wrap", optionLabel: "Red", optionsJson: "{}", prompt: "test", provider: "demo", model: "test", costUsd: 0, qaJson: "{}", attempts: 1, watermarked: false,
      photoKind: "exterior", imagePath: "pending", displayPath: "pending", entitlement: input.entitlement,
    } })
    const bytes = await sharp({ create: { width: 640, height: 480, channels: 3, background: input.color } }).jpeg().toBuffer()
    const clean = renderPath(child.id, "clean"); const display = renderPath(child.id, "display")
    await writeMedia(clean, bytes); await writeMedia(display, bytes)
    await prisma.render.update({ where: { id: child.id }, data: { imagePath: clean, displayPath: display } })
    return { child, bytes }
  }

  async function download(id: string) {
    const response = await getAfter(new Request(`https://example.com/api/media/${id}?download=1`), { params: Promise.resolve({ id }) })
    expect(response.status).toBe(200)
    return Buffer.from(await response.arrayBuffer())
  }

  async function activatePlan(userId: string) {
    const now = new Date()
    await prisma.subscription.create({ data: { userId, planId: "pro", interval: "month", status: "active", currentPeriodStart: now, currentPeriodEnd: new Date(now.getTime() + 30 * 86400000) } })
  }

  it("does not watermark a paid plan user's stacked or own-cache downloads", async () => {
    const f = await fixture()
    await activatePlan(f.user.id)
    await prisma.render.update({ where: { id: f.row.id }, data: { entitlement: "plan" } })
    const stacked = await savedChild({ userId: f.user.id, uploadId: f.upload.id, parentRenderId: f.row.id, entitlement: "stack", color: "red" })
    const cached = await savedChild({ userId: f.user.id, uploadId: f.upload.id, parentRenderId: f.row.id, entitlement: "cache", color: "purple" })
    expect(await download(stacked.child.id)).toEqual(stacked.bytes)
    expect(await download(cached.child.id)).toEqual(cached.bytes)
    expect(await shouldWatermark({ entitlement: "stack", userId: f.user.id, parentRenderId: f.row.id })).toBe(false)
    const compare = async () => {
      const response = await getAfter(new Request(`https://example.com/api/media/${stacked.child.id}?download=1&layout=compare`), { params: Promise.resolve({ id: stacked.child.id }) })
      expect(response.status).toBe(200)
      return Buffer.from(await response.arrayBuffer())
    }
    const planCompare = await compare()
    const meta = await sharp(planCompare).metadata()
    const left = await sharp(planCompare).extract({ left: 0, top: 0, width: Math.floor((meta.width! - 4) / 2), height: meta.height! }).removeAlpha().raw().toBuffer()
    expect(left.reduce((sum, value) => sum + value, 0) / left.length).toBeGreaterThan(220)
    await prisma.subscription.deleteMany({ where: { userId: f.user.id } })
    await prisma.render.update({ where: { id: f.row.id }, data: { entitlement: "intro" } })
    expect(await compare()).not.toEqual(planCompare)
  })

  it("still watermarks an intro user's stacked download, and never watermarks an unlimited account", async () => {
    const f = await fixture()
    await prisma.render.update({ where: { id: f.row.id }, data: { entitlement: "intro" } })
    const stacked = await savedChild({ userId: f.user.id, uploadId: f.upload.id, parentRenderId: f.row.id, entitlement: "stack", color: "red" })
    expect(await download(stacked.child.id)).not.toEqual(stacked.bytes)
    expect(await shouldWatermark({ entitlement: "stack", userId: f.user.id, parentRenderId: f.row.id })).toBe(true)
    const previous = process.env.UNLIMITED_RENDER_EMAILS
    process.env.UNLIMITED_RENDER_EMAILS = f.user.email!
    try {
      expect(await download(stacked.child.id)).toEqual(stacked.bytes)
      expect(await shouldWatermark({ entitlement: "intro", userId: f.user.id, parentRenderId: null })).toBe(false)
    } finally {
      if (previous === undefined) delete process.env.UNLIMITED_RENDER_EMAILS
      else process.env.UNLIMITED_RENDER_EMAILS = previous
    }
  })

  it("still rejects another account after images move to the database", async () => {
    const f = await fixture()
    viewer.deviceId = crypto.randomUUID()
    viewer.userId = "another-account"
    const before = await getBefore(new Request(`https://example.com/api/uploads/${f.upload.id}`), { params: Promise.resolve({ id: f.upload.id }) })
    const after = await getAfter(new Request(`https://example.com/api/media/${f.row.id}`), { params: Promise.resolve({ id: f.row.id }) })
    expect(before.status).toBe(404)
    expect(after.status).toBe(404)
  })

  it("duplicates a build from durable bytes and deletes the original", async () => {
    const f = await fixture()
    const copy = await duplicateBuild(f.user.id, viewer.deviceId, f.row.id)
    const copied = await prisma.render.findUniqueOrThrow({ where: { id: copy.id } })
    expect(await readMedia(copied.displayPath)).toEqual(f.after)
    await deleteBuild(f.user.id, f.row.id)
    expect(await prisma.render.findUnique({ where: { id: f.row.id } })).toBeNull()
    expect(await readMedia(copied.displayPath)).toEqual(f.after)
  })
})
