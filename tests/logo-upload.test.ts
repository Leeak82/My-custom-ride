import { createHash } from "node:crypto"
import { describe, expect, it } from "vitest"
import sharp from "sharp"
import { clampLogoScale, getProduct, normalizeOptions } from "@/lib/catalog"
import { logoCard, logoCardLayout, rasterizeLogo, stampLogo } from "@/lib/logo-stamp"
import { logoQuadFromTransform } from "@/lib/logo-placement"
import { previewLogoCardLayout } from "@/lib/logo-preview"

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

  it("scans the complete SVG while allowing an Illustrator SVG 1.1 doctype", async () => {
    const delayed = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10">${" ".repeat(600)}<image href="file:///etc/passwd"/></svg>`
    await expect(rasterizeLogo(Buffer.from(delayed), "image/svg+xml")).rejects.toThrow("external resources")
    const illustrator = Buffer.from('<?xml version="1.0"?><!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd"><svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="red"/></svg>')
    await expect(rasterizeLogo(illustrator, "image/svg+xml")).resolves.toBeInstanceOf(Buffer)
  })

  it.each([[255, "white"], [0, "black"]] as const)("keys a uniform %s JPEG background", async (background, _name) => {
    void _name
    const jpeg = await sharp({ create: { width: 120, height: 80, channels: 3, background: { r: background, g: background, b: background } } })
      .composite([{ input: Buffer.from('<svg width="120" height="80"><circle cx="60" cy="40" r="22" fill="red"/></svg>') }]).jpeg().toBuffer()
    const keyed = await rasterizeLogo(jpeg, "image/jpeg")
    const pixel = await sharp(keyed).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    expect(pixel.data[3]).toBeLessThan(20)
    expect(pixel.data[(40 * pixel.info.width + 60) * 4 + 3]).toBeGreaterThan(240)
  })

  it("only keys border-connected JPEG background and preserves enclosed white logo detail", async () => {
    const jpeg = await sharp({ create: { width: 160, height: 120, channels: 3, background: "white" } }).composite([
      { input: Buffer.from('<svg width="160" height="120"><circle cx="80" cy="60" r="42" fill="red"/><circle cx="80" cy="60" r="18" fill="white"/></svg>') },
    ]).jpeg({ quality: 95 }).toBuffer()
    const keyed = await rasterizeLogo(jpeg, "image/jpeg")
    const raw = await sharp(keyed).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    expect(raw.data[3]).toBeLessThan(20)
    expect(raw.data[(60 * raw.info.width + 80) * 4 + 3]).toBeGreaterThan(240)
  })

  it.each([0, 2, 3])("real preview layout tracks stampLogo output with %i text lines", async (lineCount) => {
    const photoWidth = 1200, photoHeight = 600
    const base = await sharp({ create: { width: photoWidth, height: photoHeight, channels: 3, background: "#777777" } }).png().toBuffer()
    const logo = await fixture(200, 100)
    const lines = ["Company", "555-0100", "example.com"].slice(0, lineCount)
    const mark = await sharp(logo).resize({ width: 720, height: 720, fit: "inside" }).metadata()
    const previewLayout = previewLogoCardLayout(mark.width!, mark.height!, lineCount)
    const transform = { x: 0.62, y: 0.44, scale: 1, rotation: 0 }
    const previewQuad = logoQuadFromTransform(transform, previewLayout.width, previewLayout.height, photoWidth, photoHeight)
    const stamped = await stampLogo(base, { logo, placement: "driver_door", lines, transform })
    const before = await sharp(base).removeAlpha().raw().toBuffer()
    const after = await sharp(stamped).removeAlpha().raw().toBuffer()
    let minX = photoWidth, minY = photoHeight, maxX = 0, maxY = 0
    for (let y = 0; y < photoHeight; y++) for (let x = 0; x < photoWidth; x++) {
      const i = (y * photoWidth + x) * 3
      if (Math.abs(before[i] - after[i]) + Math.abs(before[i + 1] - after[i + 1]) + Math.abs(before[i + 2] - after[i + 2]) > 30) {
        minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y)
      }
    }
    const actual = [(minX + maxX) / 2 / photoWidth, (minY + maxY) / 2 / photoHeight]
    const expected = [previewQuad.reduce((n, [x]) => n + x, 0) / 4, previewQuad.reduce((n, [, y]) => n + y, 0) / 4]
    expect(Math.abs(actual[0] - expected[0])).toBeLessThan(0.03)
    expect(Math.abs(actual[1] - expected[1])).toBeLessThan(0.03)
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

  it("uses shared normalized coordinates without mirroring the logo or its text", async () => {
    const photoWidth = 500; const photoHeight = 300
    const base = await sharp({ create: { width: photoWidth, height: photoHeight, channels: 3, background: "#777777" } }).png().toBuffer()
    const logo = await sharp({ create: { width: 200, height: 80, channels: 4, background: "transparent" } }).composite([
      { input: Buffer.from('<svg width="200" height="80"><rect width="90" height="80" fill="red"/><rect x="110" width="90" height="80" fill="blue"/></svg>') },
    ]).png().toBuffer()
    const transform = { x: 0.7, y: 0.3, scale: 1, rotation: 0 }
    const quad = logoQuadFromTransform(transform, 200, 80, photoWidth, photoHeight)
    const stamped = await stampLogo(base, { logo, placement: "passenger_door", lines: ["ABC"], transform })
    const raw = await sharp(stamped).raw().toBuffer({ resolveWithObject: true })
    const centerX = quad.reduce((sum, [x]) => sum + x, 0) / 4
    const centerY = quad.reduce((sum, [, y]) => sum + y, 0) / 4
    expect(Math.abs(centerX * photoWidth - 350)).toBeLessThan(1)
    expect(Math.abs(centerY * photoHeight - 90)).toBeLessThan(1)
    const left = (Math.round(centerY * photoHeight) * raw.info.width + Math.round((centerX - 0.08) * photoWidth)) * raw.info.channels
    const right = (Math.round(centerY * photoHeight) * raw.info.width + Math.round((centerX + 0.08) * photoWidth)) * raw.info.channels
    expect(raw.data[left]).toBeGreaterThan(raw.data[left + 2])
    expect(raw.data[right + 2]).toBeGreaterThan(raw.data[right])
  })

  it("maps legacy placements and clamps logo scale", () => {
    expect(clampLogoScale(0.1)).toBe(0.6)
    expect(clampLogoScale(2)).toBe(1.4)
    const fleet = getProduct("fleet-doors")!
    expect(normalizeOptions(fleet, { placement: "doors", logoScale: 9 })).toMatchObject({ placement: "driver_door", logoScale: 1.4 })
    expect(normalizeOptions(fleet, { placement: "rear" }).placement).toBe("tailgate")
  })

  it("keeps a large enclosed dark area opaque", async () => {
    const source = await sharp(Buffer.from(`<svg width="400" height="120" xmlns="http://www.w3.org/2000/svg"><rect width="400" height="120" fill="#000"/><circle cx="200" cy="60" r="52" fill="#fff"/><circle cx="200" cy="60" r="42" fill="#000"/></svg>`)).jpeg({ quality: 90 }).toBuffer()
    const keyed = await rasterizeLogo(source, "image/jpeg")
    const raw = await sharp(keyed).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    const x = Math.round(raw.info.width * 0.5), y = Math.round(raw.info.height * 0.5)
    expect(raw.data[(y * raw.info.width + x) * 4 + 3]).toBeGreaterThan(240)
  })
})

describe("opaque logo background keying", () => {
  it("makes the enclosed O hole in a BOLT logo transparent", async () => {
    const source = await sharp(Buffer.from(`<svg width="400" height="120" xmlns="http://www.w3.org/2000/svg"><rect width="400" height="120" fill="#000"/><text x="18" y="98" font-family="Arial" font-size="104" font-weight="700" fill="#fff">BOLT</text></svg>`)).jpeg({ quality: 82 }).toBuffer()
    const keyed = await rasterizeLogo(source, "image/jpeg")
    const raw = await sharp(keyed).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    const x = Math.round(raw.info.width * 0.36), y = Math.round(raw.info.height * 0.52)
    expect(raw.data[(y * raw.info.width + x) * 4 + 3]).toBeLessThan(80)
  })
})
