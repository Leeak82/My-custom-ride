import { describe, expect, it } from "vitest"
import { catalog, getProduct } from "@/lib/catalog"
import { illustrationSpec } from "@/lib/part-art"
import { partCaption, partChips, partInfo, shortPrice, stripPreviewPrefix, wordCount } from "@/lib/part-copy"

describe("part card copy", () => {
  it("turns interior parts into short chips and drops the early-preview prefix", () => {
    expect(partChips(getProduct("ekr-black-red")!)).toEqual(expect.arrayContaining(["Black", "Red stitch"]))
    expect(partChips(getProduct("momo-prototipo")!)).toContain("3-spoke")
    expect(partChips(getProduct("nardi-classic")!)).toEqual(expect.arrayContaining(["Wood rim", "3-spoke"]))
    expect(partChips(getProduct("nrg-flat-bottom")!)).toContain("Flat-bottom")
    expect(partChips(getProduct("coverking-black")!)).toContain("Black")
    expect(partChips(getProduct("coverking-tan")!)).toContain("Tan")
    expect(partChips(getProduct("tint-35")!)).toContain("35% tint")
    expect(partChips(getProduct("eibach-pro-kit")!)).toContain("1 in drop")
    expect(partChips(getProduct("fox-2-lift")!)).toContain("3.5 in lift")

    expect(illustrationSpec(getProduct("momo-prototipo")!)).toMatchObject({ kind: "steering", style: "three" })
    expect(illustrationSpec(getProduct("nardi-classic")!)).toMatchObject({ kind: "steering", style: "wood" })
    expect(illustrationSpec(getProduct("nrg-flat-bottom")!)).toMatchObject({ kind: "steering", style: "flat" })
    expect(illustrationSpec(getProduct("ekr-black-red")!)).toMatchObject({ kind: "seat", stitch: true })

    for (const product of catalog.products) {
      expect(product.about).not.toMatch(/^early preview\./i)
      const caption = partCaption(product)
      if (caption) expect(wordCount(caption)).toBeLessThanOrEqual(6)
      for (const chip of partChips(product)) expect(wordCount(chip)).toBeLessThanOrEqual(3)
      expect(partInfo(product)).not.toMatch(/early preview/i)
    }
  })

  it("keeps a price chip to the first sentence and hides disclaimer prices", () => {
    expect(shortPrice(getProduct("coverking-black")!)).toBe("$200–450")
    expect(shortPrice(getProduct("caliper-brembo-style")!)).toBeNull()
    expect(stripPreviewPrefix("Early preview. Black covers.")).toBe("Black covers.")
  })

  it("replaces cut-off upholstery lines with chips and unit prices", () => {
    expect(partChips(getProduct("uph-alcantara-avant")!)).toContain("Camel")
    expect(partChips(getProduct("uph-suedezkin")!)).toContain("Microfiber suede")
    expect(partCaption(getProduct("uph-alcantara-avant")!)).toBeNull()
    expect(partCaption(getProduct("uph-suedezkin")!)).toBeNull()
    expect(shortPrice(getProduct("uph-alcantara-avant")!)).toBe("$127/yd")
    expect(shortPrice(getProduct("uph-suedezkin")!)).toBe("$159/yd")
    expect(shortPrice(getProduct("uph-spradling-vinyl")!)).toBe("$11/yd")
    expect(shortPrice(getProduct("uph-dash-2080-m12")!)).toBe("$14/ft")
    expect(shortPrice(getProduct("uph-katzkin-thread")!)).toBe("$48/spool")
    expect(shortPrice(getProduct("uph-starlight-sedan")!)).toBe("$127.87")
    expect(shortPrice(getProduct("uph-katzkin-leather")!)).toBe("$2,195")

    for (const product of catalog.products) {
      const caption = partCaption(product)
      if (!caption) continue
      const sentence = stripPreviewPrefix(product.about).split(/[.!?]/)[0]?.trim() ?? ""
      expect(caption.replace(/[.!?]+$/, "")).toBe(sentence)
    }
  })
})
