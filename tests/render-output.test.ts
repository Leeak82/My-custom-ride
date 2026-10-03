import { describe, expect, it } from "vitest"
import sharp from "sharp"
import { assertRenderOutput, BAD_RENDER_OUTPUT, RenderOutputError } from "@/lib/images"

async function jpeg(width: number, height: number, blackBottom = false) {
  const pixels = Buffer.alloc(width * height * 3, 180)
  if (blackBottom) {
    const start = Math.floor(height * 0.7) * width * 3
    pixels.fill(0, start)
  }
  return sharp(pixels, { raw: { width, height, channels: 3 } }).jpeg({ quality: 95 }).toBuffer()
}

describe("render output validation", () => {
  it("accepts a fully decoded image with the requested dimensions", async () => {
    await expect(assertRenderOutput(await jpeg(120, 80), 120, 80)).resolves.toBeUndefined()
  })

  it("rejects a decoded image whose dimensions do not match the request", async () => {
    await expect(assertRenderOutput(await jpeg(120, 80), 121, 80)).rejects.toMatchObject({
      name: "RenderOutputError",
      message: BAD_RENDER_OUTPUT,
    })
  })

  it("rejects an almost-uniform black lower quarter", async () => {
    await expect(assertRenderOutput(await jpeg(120, 80, true), 120, 80)).rejects.toBeInstanceOf(RenderOutputError)
  })
})
