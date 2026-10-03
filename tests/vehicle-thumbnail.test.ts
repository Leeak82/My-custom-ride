import sharp from "sharp"
import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/db"
import { GET } from "@/app/api/vehicle-base/thumbnail/route"

describe("vehicle picker thumbnails", () => {
  it("serves a stored studio base as a resized JPEG without creating an upload", async () => {
    const cacheKey = `thumbnail-${crypto.randomUUID()}`
    const bytes = await sharp({ create: { width: 800, height: 600, channels: 3, background: "white" } }).jpeg().toBuffer()
    await prisma.vehicleBase.create({ data: { cacheKey, year: 2024, make: "Ram", model: "1500", color: "White", status: "ready", demo: false, bytes: new Uint8Array(bytes) } })
    const before = await prisma.upload.count()
    const response = await GET(new Request(`http://localhost/api/vehicle-base/thumbnail?key=${cacheKey}`))
    expect(response.status).toBe(200)
    expect(response.headers.get("Content-Type")).toBe("image/jpeg")
    const metadata = await sharp(Buffer.from(await response.arrayBuffer())).metadata()
    expect(metadata.width).toBe(400)
    expect(await prisma.upload.count()).toBe(before)
    const listed = await (await GET(new Request("http://localhost/api/vehicle-base/thumbnail"))).json()
    expect(listed.thumbnails).toContainEqual({ key: cacheKey, url: `/api/vehicle-base/thumbnail?key=${cacheKey}` })
  })
  it("never exposes demo artwork and never generates a missing photo", async () => {
    const cacheKey = `demo-thumb-${crypto.randomUUID()}`
    await prisma.vehicleBase.create({ data: { cacheKey, year: 2024, make: "Test", model: "Demo", status: "ready", demo: true, bytes: new Uint8Array([1, 2, 3]) } })
    expect((await GET(new Request(`http://localhost/api/vehicle-base/thumbnail?key=${cacheKey}`))).status).toBe(404)
    const count = await prisma.vehicleBase.count()
    expect((await GET(new Request("http://localhost/api/vehicle-base/thumbnail?key=missing-thumb"))).status).toBe(404)
    expect(await prisma.vehicleBase.count()).toBe(count)
    const listed = await (await GET(new Request("http://localhost/api/vehicle-base/thumbnail"))).json()
    expect(listed.thumbnails.some((row: { key: string }) => row.key === cacheKey)).toBe(false)
  })
})
