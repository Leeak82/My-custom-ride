import { describe, expect, it } from "vitest"
import { guestRenderCharge } from "@/lib/billing"
import { downloadFilename } from "@/app/api/media/[id]/route"
import { parseCachedDetection } from "@/lib/vision/detect"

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
})
