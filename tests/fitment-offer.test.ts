import { createHash } from "crypto"
import fs from "fs"
import { describe, expect, it } from "vitest"
import catalog from "@/data/catalog.json"
import { fitmentBadge, offeredWheelSizes, preferredFitSize, wontFitYour } from "@/lib/fitment/badge"
import type { FitmentSpec } from "@/lib/fitment/types"
import { productPhotoUrl } from "@/lib/catalog-photo"

const ram: FitmentSpec = {
  source: "estimated",
  boltPattern: "6x139.7",
  centerBore: 77.8,
  diameters: [18, 20, 22],
  plusDiameters: [],
  offsetMin: null,
  offsetMax: null,
  widthMin: null,
  widthMax: null,
  tireSizes: [],
  plusTireSizes: [],
  trim: null,
  note: "",
}

describe("wheel sizes for a Ram 1500", () => {
  it("hides a 5-lug TE37 and a 15 inch size, and picks a 20 inch truck wheel", () => {
    expect(fitmentBadge({ productId: "rays-te37", size: "15x8", spec: ram })?.status).toBe("wont")
    expect(offeredWheelSizes("rays-te37", ["15x8", "16x8", "17x9", "18x9.5"], ram)).toEqual([])
    expect(fitmentBadge({ productId: "method-mr305", size: "15x8", spec: ram })?.status).toBe("wont")
    expect(offeredWheelSizes("method-mr305", ["17x8.5", "18x9", "20x9"], ram)).toEqual(["17x8.5", "18x9", "20x9"])
    expect(preferredFitSize("method-mr305", ["17x8.5", "18x9", "20x9"], ram)).toBe("20x9")
    expect(fitmentBadge({ productId: "method-mr305", size: "20x9", spec: ram })?.status).toBe("partial")
    expect(fitmentBadge({ productId: "method-mr305", size: "20x9", spec: ram })?.label).toBe("Bolt pattern and size match, clearance not verified")
    expect(wontFitYour("Ram", "1500")).toBe("Won't fit your Ram 1500")
  })

  it("points each product at its own photograph", () => {
    expect(productPhotoUrl("rays-te37")).toBe("/catalog/products/rays-te37.jpg")
    expect(productPhotoUrl("method-mr305")).not.toBe(productPhotoUrl("fuel-d551"))
  })
})

describe("catalog product photographs", () => {
  it("stores a different image for every product", () => {
    const seen = new Map<string, string>()
    for (const product of catalog.products) {
      const file = `public${productPhotoUrl(product.id)}`
      expect(fs.existsSync(file), product.id).toBe(true)
      const hash = createHash("sha256").update(fs.readFileSync(file)).digest("hex")
      const prior = seen.get(hash)
      expect(prior, `${product.id} uses the same photo as ${prior}`).toBeUndefined()
      seen.set(hash, product.id)
    }
  })
})
