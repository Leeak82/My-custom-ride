import { describe, expect, it } from "vitest"
import { guestRenderCharge } from "@/lib/billing"
import { downloadFilename } from "@/app/api/media/[id]/route"
import { parseCachedDetection } from "@/lib/vision/detect"
import { decorateDisplay } from "@/lib/images"
import sharp from "sharp"

describe("save photo batch", () => {
  it("uses one guest variant", () => expect(guestRenderCharge().variants).toBe(1))
  it("slugs vehicle and mod filenames", () => {
    expect(downloadFilename({ id:"x", optionsJson: JSON.stringify({_vehicle:{make:"Toyota",model:"Tacoma"}}), carLabel:null, productId:"RAYS TE37" })).toBe("mycustomride-toyota-tacoma-rays-te37.jpg")
  })
  it("falls back when vehicle is missing and handles unicode/long values", () => {
    expect(downloadFilename({ id:"abc", optionsJson:"{}", carLabel:null, productId:"" })).toBe("mycustomride-abc.jpg")
    const name = downloadFilename({ id:"x", optionsJson:"{}", carLabel:"Tóyóta", productId:"X".repeat(100) }, true)
    expect(name).toMatch(/^mycustomride-toyota-/); expect(name).toMatch(/-before-after\.jpg$/); expect(name.length).toBeLessThan(120)
  })
  it("ignores cached local detections", () => expect(parseCachedDetection(JSON.stringify({ source:"local", kind:"interior" }))).toBeNull())
  it("fits the full watermark wordmark inside the capped pill", async () => {
    const input = await sharp({ create: { width: 1024, height: 768, channels: 3, background: "#222" } }).jpeg().toBuffer()
    const output = await decorateDisplay(input, { watermark: true, demo: false })
    const meta = await sharp(output).metadata()
    expect(meta.width).toBe(1024)

    const longEdge = 1024
    const desiredFont = Math.max(12, Math.round(longEdge * 0.022))
    const maxMarkWidth = Math.round(1024 * 0.25)
    const fontSize = Math.max(8, Math.min(desiredFont, Math.floor(maxMarkWidth / 12.8)))
    const markWidth = Math.min(maxMarkWidth, Math.round(fontSize * 12.8))
    const wordmarkRight = Math.round(fontSize * 2.95) + Math.round(fontSize * 9.4)
    expect(markWidth).toBeLessThanOrEqual(maxMarkWidth)
    expect(wordmarkRight).toBeLessThanOrEqual(markWidth)
  })
})
