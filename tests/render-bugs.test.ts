import { describe, expect, it } from "vitest"
import fs from "fs"
import sharp from "sharp"
import { acceptEditQa } from "@/lib/ai/pipeline"
import { OPENAI_MAX_EDGE, OPENAI_MAX_PIXELS, OPENAI_MIN_PIXELS, openaiEditSize } from "@/lib/ai/openai"
import { getProduct, normalizeOptions } from "@/lib/catalog"
import { compositeChanged, normalizePhoto } from "@/lib/images"
import { shiftRide } from "@/lib/demo-edit"
import { productPhotoUrl } from "@/lib/catalog-photo"
import { facebookSharer, RATE_MY_RIDE_CAPTION, renderRateCard } from "@/lib/rate-my-ride"
import { selectionBlock } from "@/lib/fitment/selection"
import { detectEditMask, coverage } from "@/lib/segment"
import { buildEditPrompt, promptDetail, stanceRequest } from "@/lib/prompt"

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

describe("parts that do not fit the confirmed vehicle", () => {
  const rav4 = { year: 2024, make: "Toyota", model: "RAV4", body: "suv", class: "car" as const, listed: true }

  it("blocks a sedan spring and a Civic sill, and keeps a truck lift", () => {
    expect(selectionBlock(getProduct("eibach-pro-kit")!, rav4, null)).toBe("Won't fit your Toyota RAV4")
    expect(selectionBlock(getProduct("seibon-civic-sills")!, rav4, null)).toBe("Won't fit your Toyota RAV4")
    expect(selectionBlock(getProduct("fox-2-lift")!, rav4, null)).toBeNull()
    expect(selectionBlock(getProduct("seibon-civic-sills")!, { year: 2018, make: "Honda", model: "Civic", body: "sedan", listed: true }, null)).toBeNull()
  })
})

describe("interior edits", () => {
  it("asks for an obvious wheel, seat, dash, and trim change", () => {
    expect(buildEditPrompt({ product: getProduct("momo-prototipo")!, options: {} })).toContain("steering wheel itself")
    expect(buildEditPrompt({ product: getProduct("coverking-black")!, options: {} })).toContain("obvious on both front seats")
    expect(buildEditPrompt({ product: getProduct("uph-dash-2080-m12")!, options: {} })).toContain("obvious across the dashboard top")
    expect(buildEditPrompt({ product: getProduct("seibon-civic-sills")!, options: {} })).toContain("door-sill trim")
  })

  it("masks the steering wheel instead of the windshield", async () => {
    const width = 320
    const height = 240
    const raw = Buffer.alloc(width * height * 3, 40)
    for (let y = 0; y < 70; y++) {
      for (let x = 0; x < width; x++) {
        const offset = (y * width + x) * 3
        raw[offset] = 180
        raw[offset + 1] = 200
        raw[offset + 2] = 220
      }
    }
    const cx = 120
    const cy = 140
    const radius = 36
    for (let y = cy - radius - 8; y <= cy + radius + 8; y++) {
      for (let x = cx - radius - 8; x <= cx + radius + 8; x++) {
        const dx = x - cx
        const dy = y - cy
        const dist = Math.hypot(dx, dy)
        if (dist > radius + 6) continue
        const offset = (y * width + x) * 3
        const rim = dist > radius - 8
        raw[offset] = rim ? 12 : 210
        raw[offset + 1] = rim ? 12 : 210
        raw[offset + 2] = rim ? 12 : 210
      }
    }
    const jpeg = await sharp(raw, { raw: { width, height, channels: 3 } }).jpeg().toBuffer()
    const mask = await detectEditMask(jpeg, width, height, "steering")
    expect(coverage(mask.edit)).toBeGreaterThan(0.01)
    expect(coverage(mask.edit)).toBeLessThan(0.35)
    let top = 0
    const topCount = width * 40
    for (let i = 0; i < topCount; i++) if (mask.edit[i] >= 128) top += 1
    expect(top / topCount).toBeLessThan(0.05)
  })
})

describe("stance lift visibility", () => {
  it("makes a lift explicit and accepts visible stance movement without accepting no-change", async () => {
    const lift = getProduct("fox-2-lift")!
    const prompt = buildEditPrompt({ product: lift, options: {} })
    const customLift = buildEditPrompt({ product: getProduct("custom-stance")!, options: { text: "3 inch lift" } })
    expect(customLift).toContain("Raise the whole body and frame")
    expect(prompt).toContain("hand-width")
    expect(prompt).toContain("subtle or invisible lift is a failure")
    expect(prompt).toContain("Only the body moves vertically. The wheels and tires stay")
    expect(acceptEditQa({ inside: 1, outside: 10 }, "stance", 0.02).ok).toBe(true)
    expect(acceptEditQa({ inside: 1, outside: 2 }, "stance", 0).ok).toBe(false)
    expect(acceptEditQa({ inside: 1, outside: 30 }, "stance", 0.02).ok).toBe(false)
    const original = await sharp({ create: { width: 200, height: 120, channels: 3, background: { r: 18, g: 18, b: 18 } } }).jpeg().toBuffer()
    const raw = await sharp(original).raw().toBuffer({ resolveWithObject: true })
    const shifted = Buffer.from(raw.data)
    for (let y = 55; y < 90; y++) for (let x = 30; x < 170; x++) { const o=(y*200+x)*3; shifted[o]=70; shifted[o+1]=70; shifted[o+2]=70 }
    const edited = await sharp(shifted, { raw: { width: 200, height: 120, channels: 3 } }).jpeg().toBuffer()
    const composed = await compositeChanged(original, edited, { threshold: 8 })
    expect(composed.changedFraction).toBeGreaterThan(0.01)
  })
})

describe("demo ride height", () => {
  async function structured(width: number, height: number) {
    const svg = Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><rect width="${width}" height="${height}" fill="#2a2c30"/><rect x="${width * 0.1}" y="${height * 0.35}" width="${width * 0.8}" height="${height * 0.3}" fill="#55585e"/><circle cx="${width * 0.28}" cy="${height * 0.7}" r="${height * 0.12}" fill="#0b0b0b"/><circle cx="${width * 0.72}" cy="${height * 0.7}" r="${height * 0.12}" fill="#0b0b0b"/></svg>`)
    return sharp(svg).jpeg().toBuffer()
  }

  async function bandChange(before: Buffer, after: Buffer, width: number, height: number) {
    const [a, b] = await Promise.all([sharp(before).greyscale().raw().toBuffer(), sharp(after).greyscale().raw().toBuffer()])
    let inBand = 0, outBand = 0, inCount = 0, outCount = 0
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = y * width + x
      const moved = Math.abs(a[i] - b[i]) > 22 ? 1 : 0
      const band = x >= width * 0.05 && x < width * 0.95 && y >= height * 0.28 && y < height * 0.94
      if (band) { inBand += moved; inCount++ } else { outBand += moved; outCount++ }
    }
    return { inBand: inBand / inCount, outBand: outBand / outCount }
  }

  it("keeps exact dimensions and changes pixels inside the vehicle band for a lift and a drop", async () => {
    const width = 640, height = 480
    const photo = await structured(width, height)
    for (const inches of [3.5, -2]) {
      const out = await shiftRide(photo, width, height, inches)
      const meta = await sharp(out).metadata()
      expect({ width: meta.width, height: meta.height }).toEqual({ width, height })
      const change = await bandChange(photo, out, width, height)
      console.log(JSON.stringify({ event: "demo_shift_ride", inches, width: meta.width, height: meta.height, ...change }))
      expect(change.inBand).toBeGreaterThan(0.01)
    }
    const flat = await sharp({ create: { width, height, channels: 3, background: { r: 40, g: 40, b: 40 } } }).jpeg().toBuffer()
    expect((await bandChange(flat, await shiftRide(flat, width, height, 3.5), width, height)).inBand).toBeGreaterThan(0.01)
  })

  it("reads lift or drop and inches from the owner's text", () => {
    const custom = getProduct("custom-stance")!
    expect(stanceRequest(custom, { text: "3 inch lift" })).toEqual({ direction: "raise", inches: 3, signed: 3 })
    expect(stanceRequest(custom, { text: "2in drop" })).toEqual({ direction: "lower", inches: 2, signed: -2 })
    expect(stanceRequest(getProduct("fox-2-lift")!, {})).toEqual({ direction: "raise", inches: 3.5, signed: 3.5 })
    expect(stanceRequest(getProduct("eibach-pro-kit")!, {})).toEqual({ direction: "lower", inches: 1, signed: -1 })
    const prompt = buildEditPrompt({ product: custom, options: { text: "3 inch lift" } })
    expect(prompt).toContain('The owner described it as: "3 inch lift"')
    expect(prompt).toContain("lifted about 3 inches")
    expect(buildEditPrompt({ product: custom, options: { text: "2 inch drop" } })).toContain("about 2 inches lower")
    expect(promptDetail(buildEditPrompt({ product: getProduct("fox-2-lift")!, options: {} }))).toMatch(/^Show this same vehicle lifted about 3.5 inches/)
  })
})
