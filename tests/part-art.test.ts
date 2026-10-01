import { describe, expect, it } from "vitest"
import { catalog, getProduct } from "@/lib/catalog"
import { buildFallback } from "@/lib/mod-fallbacks"
import { illustrationSpec, licensedImageUrl, spokeStyle } from "@/lib/part-art"

const KINDS = new Set([
  "wheel",
  "tire",
  "chip",
  "tint",
  "stance",
  "light",
  "caliper",
  "glow",
  "seat",
  "steering",
  "ambient",
  "body",
  "exhaust",
  "audio",
  "graphic",
  "logo",
  "shift",
  "plate",
  "headliner",
  "floor",
  "bar",
  "lever",
  "screen",
  "tank",
])

describe("part illustrations", () => {
  it("covers every catalog product and every generic or custom option", () => {
    for (const product of catalog.products) {
      const spec = illustrationSpec(product)
      expect(KINDS.has(spec.kind), product.id).toBe(true)
    }
    for (const category of catalog.categories) {
      for (const kind of ["generic", "custom"] as const) {
        const spec = illustrationSpec(buildFallback(category.id, kind))
        expect(KINDS.has(spec.kind), `${kind}-${category.id}`).toBe(true)
      }
    }
  })

  it("matches spoke style, film finish, tint shade, and stance direction", () => {
    expect(illustrationSpec(getProduct("rays-te37")!)).toMatchObject({ kind: "wheel", spokes: "six", color: "#8C5A32" })
    expect(illustrationSpec(getProduct("enkei-rpf1")!)).toMatchObject({ kind: "wheel", spokes: "split" })
    expect(illustrationSpec(getProduct("bbs-lm")!)).toMatchObject({ kind: "wheel", spokes: "mesh" })
    expect(illustrationSpec(getProduct("method-mr305")!)).toMatchObject({ kind: "wheel", spokes: "beadlock" })
    expect(spokeStyle("Y-shaped split spokes")).toBe("y")
    expect(spokeStyle("classic five-spoke muscle face")).toBe("five")
    expect(spokeStyle("eight thick rally spokes")).toBe("rally")

    const carbon = catalog.products.find((product) => product.category === "wrap" && product.visual.includes("carbon"))
    expect(illustrationSpec(carbon!)).toMatchObject({ kind: "chip", finish: "carbon" })
    const matte = catalog.products.find((product) => product.category === "wrap" && product.visual.includes("matte"))
    expect(illustrationSpec(matte!)).toMatchObject({ kind: "chip", finish: "matte" })

    const dark = illustrationSpec(catalog.products.find((product) => product.category === "tint" && product.vlt === 5)!)
    const light = illustrationSpec(catalog.products.find((product) => product.category === "tint" && product.vlt === 70)!)
    expect(dark).toMatchObject({ kind: "tint", vlt: 5 })
    expect(light).toMatchObject({ kind: "tint", vlt: 70 })

    const dropped = illustrationSpec(catalog.products.find((product) => product.category === "stance" && (product.inches ?? 0) < 0)!)
    const lifted = illustrationSpec(catalog.products.find((product) => product.category === "stance" && (product.inches ?? 0) > 0)!)
    expect(dropped.kind === "stance" && dropped.inches < 0).toBe(true)
    expect(lifted.kind === "stance" && lifted.inches > 0).toBe(true)

    expect(illustrationSpec(buildFallback("tires", "generic"))).toMatchObject({ kind: "tire", tread: "all-season" })
    expect(illustrationSpec(buildFallback("calipers", "generic"))).toMatchObject({ kind: "caliper", color: "#E10600" })
    expect(illustrationSpec(buildFallback("underglow", "generic"))).toMatchObject({ kind: "glow", color: "#F5F5F2" })
    expect(illustrationSpec(buildFallback("tint", "generic"))).toMatchObject({ kind: "tint", vlt: 35 })
  })

  it("uses a licensed image URL when one is set", () => {
    const product = getProduct("rays-te37")!
    expect(licensedImageUrl(product)).toBeNull()
    expect(licensedImageUrl({ imageUrl: "  " })).toBeNull()
    expect(licensedImageUrl({ imageUrl: "not a url" })).toBeNull()
    expect(licensedImageUrl({ ...product, imageUrl: " https://cdn.example/te37.jpg " })).toBe("https://cdn.example/te37.jpg")
  })
})
