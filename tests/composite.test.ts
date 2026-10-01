import fs from "fs"
import sharp from "sharp"
import { describe, expect, it } from "vitest"
import { looksHeadOn } from "../lib/framing"
import { compositeChanged } from "../lib/images"

async function solid(w: number, h: number, paint: (x: number, y: number) => [number, number, number]) {
  const buf = Buffer.alloc(w * h * 3)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) buf.set(paint(x, y), (y * w + x) * 3)
  return sharp(buf, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer()
}

describe("compositeChanged", () => {
  it("keeps edited regions, fills low-contrast holes inside them, and restores untouched pixels", async () => {
    const w = 400
    const h = 300
    const inBox = (x: number, y: number) => x >= 100 && x < 300 && y >= 80 && y < 220
    const inHole = (x: number, y: number) => x >= 190 && x < 210 && y >= 140 && y < 160
    const original = await solid(w, h, () => [40, 60, 160])
    const edited = await solid(w, h, (x, y) =>
      inBox(x, y) ? (inHole(x, y) ? [52, 62, 150] : [70, 70, 72]) : [40 + ((x + y) % 3), 60, 160],
    )
    const { image } = await compositeChanged(original, edited)
    const raw = await sharp(image).raw().toBuffer()
    const px = (x: number, y: number) => Array.from(raw.subarray((y * w + x) * 3, (y * w + x) * 3 + 3))
    expect(Math.abs(px(150, 100)[2] - 72)).toBeLessThan(12)
    expect(Math.abs(px(200, 150)[2] - 150)).toBeLessThan(12)
    expect(Math.abs(px(20, 20)[2] - 160)).toBeLessThan(8)
  })
})

describe("looksHeadOn", () => {
  it("flags a mirror image and leaves a side photo alone", async () => {
    const width = 200
    const height = 140
    const mirror = Buffer.alloc(width * height * 3)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const source = x < width / 2 ? x : width - 1 - x
        const v = (source * 3 + y) % 255
        mirror.set([v, v, 80], (y * width + x) * 3)
      }
    }
    const jpeg = await sharp(mirror, { raw: { width, height, channels: 3 } }).jpeg().toBuffer()
    expect((await looksHeadOn(jpeg)).headOn).toBe(true)

    const side = fs.readFileSync("public/samples/ram-side.jpg")
    const framing = await looksHeadOn(side)
    expect(framing.symmetry).toBeGreaterThan(22)
    expect(framing.headOn).toBe(false)
  })
})
