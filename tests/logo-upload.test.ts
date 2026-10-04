import { describe, expect, it } from "vitest"
import sharp from "sharp"
import { clampLogoScale, getProduct, normalizeOptions } from "@/lib/catalog"
import { rasterizeLogo } from "@/lib/logo-stamp"

describe("fleet logo uploads", () => {
  it("rejects files over 5 MB before decoding", async () => {
    await expect(rasterizeLogo(Buffer.alloc(5 * 1024 * 1024 + 1), "image/png")).rejects.toThrow("5 MB")
  })

  it("rejects source dimensions over 4000 pixels", async () => {
    const wide = await sharp({ create: { width: 4001, height: 1, channels: 4, background: "red" } }).png().toBuffer()
    await expect(rasterizeLogo(wide, "image/png")).rejects.toThrow("4000 px")
  })

  it("rasterizes SVG and never returns its raw active markup", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><script>alert(1)</script><rect width="200" height="100" fill="red"/></svg>')
    const output = await rasterizeLogo(svg, "image/svg+xml")
    expect(output.subarray(1, 4).toString()).toBe("PNG")
    expect(output.includes(Buffer.from("script"))).toBe(false)
  })

  it("clamps the logo scale in normalized render options", () => {
    expect(clampLogoScale(0.1)).toBe(0.6)
    expect(clampLogoScale(2)).toBe(1.4)
    expect(clampLogoScale(Number.NaN)).toBe(1)
    const fleet = getProduct("fleet-doors")
    expect(fleet).toBeTruthy()
    expect(normalizeOptions(fleet!, { logoScale: 9 }).logoScale).toBe(1.4)
  })
})
