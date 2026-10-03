import { describe, expect, it } from "vitest"
import fs from "fs"
import sharp from "sharp"
import { acceptEditQa } from "@/lib/ai/pipeline"
import { OPENAI_MAX_EDGE, OPENAI_MAX_PIXELS, OPENAI_MIN_PIXELS, openaiEditSize } from "@/lib/ai/openai"
import { getProduct, normalizeOptions } from "@/lib/catalog"
import { normalizePhoto } from "@/lib/images"
import { productPhotoUrl } from "@/lib/catalog-photo"
import { facebookSharer, RATE_MY_RIDE_CAPTION, renderRateCard } from "@/lib/rate-my-ride"

function assertFrame(size: string, sourceRatio?: number) {
  const [width, height] = size.split("x").map(Number)
  expect(width % 16).toBe(0)
  expect(height % 16).toBe(0)
  expect(Math.max(width, height)).toBeLessThanOrEqual(OPENAI_MAX_EDGE)
  expect(width * height).toBeGreaterThanOrEqual(OPENAI_MIN_PIXELS)
  expect(width * height).toBeLessThanOrEqual(OPENAI_MAX_PIXELS)
  const ratio = Math.max(width, height) / Math.min(width, height)
  expect(ratio).toBeLessThanOrEqual(3)
  if (sourceRatio && sourceRatio <= 3 && sourceRatio >= 1 / 3) {
    expect(ratio).toBeGreaterThan(sourceRatio * 0.9)
    expect(ratio).toBeLessThan(sourceRatio * 1.1)
  }
}

describe("openai edit size", () => {
  it("keeps a landscape photo and scales a short portrait up to the minimum", () => {
    expect(openaiEditSize(640, 480)).toBe("1536x1152")
    assertFrame(openaiEditSize(640, 480), 640 / 480)
    const portrait = openaiEditSize(416, 1024, 1024)
    assertFrame(portrait, 1024 / 416)
    expect(portrait).not.toBe("416x1024")
    const phone = openaiEditSize(576, 1024, 1024)
    assertFrame(phone, 1024 / 576)
    assertFrame(openaiEditSize(100, 4000, 1024), 3)
    assertFrame(openaiEditSize(8000, 100, 3840), 3)
    assertFrame(openaiEditSize(4000, 4000, 3840), 1)
  })
})

describe("upload ratio", () => {
  it("rejects a photo past 3:1 and keeps a tall phone photo", async () => {
    const extreme = await sharp({
      create: { width: 400, height: 1600, channels: 3, background: { r: 20, g: 40, b: 60 } },
    }).jpeg().toBuffer()
    await expect(normalizePhoto(extreme)).rejects.toThrow("Crop your photo a bit")
    const phone = await sharp({
      create: { width: 576, height: 1024, channels: 3, background: { r: 30, g: 60, b: 90 } },
    }).jpeg().toBuffer()
    const saved = await normalizePhoto(phone, 1024)
    expect(saved.width).toBe(576)
    expect(saved.height).toBe(1024)
  })
})

describe("mod options stay on their item", () => {
  it("drops paint finish and hex from a wheel and keeps 20x9", () => {
    const wheel = getProduct("method-mr305")!
    const clean = normalizeOptions(wheel, { finish: "metallic", hex: "#112233", size: "20x9" })
    expect(clean.hex).toBeUndefined()
    expect(clean.size).toBe("20x9")
    expect(clean.finish).not.toBe("metallic")
    const custom = getProduct("custom-wheels")!
    expect(normalizeOptions(custom, { finish: "metallic", hex: "#112233", size: "20x9", text: "deep dish" })).toMatchObject({
      size: "20x9",
      text: "deep dish",
    })
  })
})

describe("tint and wrap still count when the mask misses", () => {
  it("accepts a visible tint or wrap that the mask barely saw", () => {
    expect(acceptEditQa({ inside: 1, outside: 2 }, "tint", 0.02).ok).toBe(true)
    expect(acceptEditQa({ inside: 1, outside: 2 }, "wrap", 0.02).ok).toBe(true)
    expect(acceptEditQa({ inside: 1, outside: 2 }, "tint", 0.001).ok).toBe(false)
    expect(acceptEditQa({ inside: 1, outside: 2 }, "wheels", 0.02).ok).toBe(false)
  })
})

describe("rate my ride card", () => {
  it("builds a 1200x630 card and a Facebook sharer link", async () => {
    const photo = await sharp({
      create: { width: 400, height: 800, channels: 3, background: { r: 20, g: 70, b: 120 } },
    }).jpeg().toBuffer()
    const card = await renderRateCard(photo)
    const meta = await sharp(card).metadata()
    expect(meta.width).toBe(1200)
    expect(meta.height).toBe(630)
    expect(meta.format).toBe("jpeg")
    const share = new URL(facebookSharer("https://example.com/r/token"))
    expect(share.origin + share.pathname).toBe("https://www.facebook.com/sharer/sharer.php")
    expect(share.searchParams.get("u")).toBe("https://example.com/r/token")
    expect(share.searchParams.get("quote")).toBe(RATE_MY_RIDE_CAPTION)
    expect(fs.existsSync(`public${productPhotoUrl("custom-wheels")}`)).toBe(true)
  })
})
