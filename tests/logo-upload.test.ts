import { createHash } from "node:crypto"
import { describe, expect, it } from "vitest"
import sharp from "sharp"
import { clampLogoScale, getProduct, normalizeOptions } from "@/lib/catalog"
import { rasterizeLogo, stampLogo } from "@/lib/logo-stamp"

async function changedArea(before: Buffer, after: Buffer) {
  const a = await sharp(before).removeAlpha().raw().toBuffer()
  const b = await sharp(after).removeAlpha().raw().toBuffer()
  let changed = 0
  for (let i = 0; i < a.length; i += 3) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 20) changed++
  return changed
}

async function fixture(width: number, height: number) {
  return sharp({ create: { width, height, channels: 4, background: { r: 240, g: 40, b: 30, alpha: 1 } } }).png().toBuffer()
}

describe("fleet logo uploads", () => {
  it("rejects files over 5 MB before decoding", async () => {
    await expect(rasterizeLogo(Buffer.alloc(5 * 1024 * 1024 + 1), "image/png")).rejects.toThrow("5 MB")
  })

  it("checks actual format and dimensions regardless of the supplied label", async () => {
    await expect(rasterizeLogo(Buffer.from("not an image"), "image/png")).rejects.toThrow("valid PNG")
    const wide = await fixture(4001, 1)
    await expect(rasterizeLogo(wide, "image/jpeg")).rejects.toThrow("4000 px")
    const exactSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="10"><rect width="4000" height="10" fill="red"/></svg>')
    await expect(rasterizeLogo(exactSvg, "text/plain")).resolves.toBeInstanceOf(Buffer)
  })

  it.each([
    '<svg xmlns="http://www.w3.org/2000/svg"><image href="http://example.com/a.png"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><style>@import "file:///etc/passwd";</style></svg>',
    '<!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><svg xmlns="http://www.w3.org/2000/svg">&xxe;</svg>',
  ])("blocks active SVG resources without fetching them", async (svg) => {
    await expect(rasterizeLogo(Buffer.from(svg), "image/svg+xml")).rejects.toThrow("external resources or entities")
  })

  it.each([[180, 180], [360, 90]])("stamps %ix%i logos at every scale and grows the painted area", async (width, height) => {
    const base = await sharp({ create: { width: 640, height: 480, channels: 3, background: { r: 90, g: 110, b: 130 } } }).jpeg().toBuffer()
    const logo = await fixture(width, height)
    const areas: number[] = []
    for (const scale of [0.6, 1, 1.4]) {
      const stamped = await stampLogo(base, { logo, placement: "driver_door", lines: [], scale })
      areas.push(await changedArea(base, stamped))
    }
    expect(areas[1]).toBeGreaterThan(areas[0])
    expect(areas[2]).toBeGreaterThan(areas[1])
  })

  it("renders every placement differently", async () => {
    const base = await sharp({ create: { width: 640, height: 480, channels: 3, background: { r: 90, g: 110, b: 130 } } }).jpeg().toBuffer()
    const logo = await fixture(200, 100)
    const hashes = await Promise.all(["driver_door", "passenger_door", "tailgate", "hood"].map(async (placement) => createHash("sha256").update(await stampLogo(base, { logo, placement, lines: [] })).digest("hex")))
    expect(new Set(hashes).size).toBe(4)
  })

  it("maps legacy placements and clamps logo scale", () => {
    expect(clampLogoScale(0.1)).toBe(0.6)
    expect(clampLogoScale(2)).toBe(1.4)
    const fleet = getProduct("fleet-doors")!
    expect(normalizeOptions(fleet, { placement: "doors", logoScale: 9 })).toMatchObject({ placement: "driver_door", logoScale: 1.4 })
    expect(normalizeOptions(fleet, { placement: "rear" }).placement).toBe("tailgate")
  })
})
