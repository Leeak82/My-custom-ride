import fs from "node:fs"
import { describe, expect, it } from "vitest"
import { categoryPhotoUrl, groupPhotoUrl } from "@/lib/catalog-photo"
import { modGroups } from "@/lib/mod-offers"

describe("catalog photographs", () => {
  it("has a photograph for every car and motorcycle category", () => {
    const ids = new Set([...modGroups("car"), ...modGroups("motorcycle")].map((group) => group.id))
    for (const id of ids) {
      expect(fs.existsSync(`public/catalog/categories/${groupPhotoUrl(id).replace("/catalog/categories/", "")}`)).toBe(true)
    }
  })

  it("uses the category photograph for an interior section", () => {
    expect(categoryPhotoUrl("interior", "steering")).toBe("/catalog/categories/steering.jpg")
    expect(categoryPhotoUrl("upholstery", "headliner")).toBe("/catalog/categories/headliner.jpg")
    expect(categoryPhotoUrl("mwheels")).toBe("/catalog/categories/mwheels.jpg")
  })
})
