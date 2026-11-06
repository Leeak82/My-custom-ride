import fs from "fs"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { BuildDecision } from "@/components/studio/build-decision"
import { decisionSummaryLines, fitmentCheckLine, modsForLook, samePhotoLooks, unresolvedFitment, type DecisionRender } from "@/lib/build-decision"
import { getProduct } from "@/lib/catalog"
import { catalogWheelFit } from "@/lib/fitment/badge"
import { lookupLocalFitment } from "@/lib/fitment"
import type { RenderDTO } from "@/lib/dto"

function render(id: string, productId: string, label: string, option: string, parent: string | null, uploadId = "upl"): RenderDTO {
  return {
    id,
    category: productId.startsWith("enkei") ? "wheels" : "wrap",
    productId,
    label,
    optionLabel: option,
    demo: true,
    watermarked: false,
    provider: "demo",
    model: "demo",
    costUsd: 0,
    attempts: 1,
    qa: { inside: 1, outside: 0, retried: false, passed: true },
    shareToken: null,
    imageUrl: `/api/media/${id}`,
    beforeUrl: "/api/uploads/upl",
    originalUrl: "/api/uploads/upl",
    createdAt: "2026-11-06T00:00:00.000Z",
    carLabel: "2018 Honda Civic",
    shopSlug: null,
    parentRenderId: parent,
    uploadId,
    links: [],
    phase: 1,
    priceNote: null,
    about: "",
  }
}

describe("build decision", () => {
  it("compares two looks of the same photo and leaves the budget blank", () => {
    const spec = lookupLocalFitment({ year: 2018, make: "Honda", model: "Civic" })
    const wheels = render("look-a", "enkei-rpf1", "Enkei RPF1", "Gold 17x9", null)
    const wrap = render("look-b", "3m-2080-g12", "3M wrap", "Gloss black", null)
    const other = render("look-c", "enkei-rpf1", "Other photo", "17x9", null, "other")
    expect(samePhotoLooks([wheels, wrap, other], "upl").map((item) => item.id)).toEqual(["look-a", "look-b"])
    const html = renderToStaticMarkup(createElement(BuildDecision, { renders: [wheels, wrap, other], uploadId: "upl", spec }))
    expect(html).toContain("Compare two looks")
    expect(html).toContain("Enkei RPF1")
    expect(html).toContain("3M wrap")
    expect(html).not.toContain("Other photo")
    expect(html).toContain("Your own estimate. My Custom Ride does not supply this price.")
    expect(html).toContain('placeholder="Your own number"')
    expect(html).toContain("Previews are not fitment confirmation")
    expect(html).toContain("Download summary")
    expect(html).toContain("Missing: Center bore")
    const lines = decisionSummaryLines([
      { mods: [{ name: "Enkei RPF1", option: "Gold 17x9" }], budget: "", unresolved: [{ label: "Offset", state: "missing" }] },
      { mods: [{ name: "3M wrap", option: "Gloss black" }], budget: "800", unresolved: [] },
    ])
    expect(lines).toContain("Your estimate: not entered")
    expect(lines).toContain("Your estimate: 800")
    expect(lines.join("\n")).toContain("Previews are not fitment confirmation")
    expect(lines.join(" ")).not.toMatch(/\$\d/)
    const chain: DecisionRender[] = [
      { id: "look-b", uploadId: "upl", productId: "3m-2080-g12", label: "3M wrap", optionLabel: "Gloss black", imageUrl: "/api/media/look-b", parentRenderId: "look-a" },
      wheels,
    ]
    expect(modsForLook("look-b", chain).map((mod) => mod.name)).toEqual(["Enkei RPF1", "3M wrap"])
    expect(unresolvedFitment([{ productId: "enkei-rpf1", size: "17x9" }], spec).some((check) => check.state !== "pass")).toBe(true)
  })

  it("keeps the motorcycle before/after and marks the car slot as a placeholder", () => {
    const page = fs.readFileSync("app/page.tsx", "utf8")
    expect(page).toContain("/samples/motorcycle-mt07.jpg")
    expect(page).toContain("/samples/motorcycle-mt07-after.jpg")
    expect(page).toContain("Trougnouf")
    expect(page).toContain("Car before / after")
    expect(page).toContain("Placeholder")
    expect(page).toContain("TODO: licensed car before/after")
    expect(page).not.toMatch(/https?:\/\/upload\.wikimedia/)
  })

  it("shows Won't fit when the catalog center bore is smaller than the hub", () => {
    const spec = lookupLocalFitment({ year: 2018, make: "Honda", model: "Civic" })
    const listed = getProduct("enkei-rpf1")
    expect(listed?.category).toBe("wheels")
    const wheel = { ...listed!, centerBore: 60, offset: 45 }
    expect(catalogWheelFit(wheel)).toEqual({ centerBore: 60, offset: 45 })
    const rows = unresolvedFitment([{ productId: wheel.id, size: "16x8" }], spec, () => wheel)
    const verdict = rows.find((row) => row.verdict === "wont")
    expect(verdict?.label).toBe("Won't fit")
    expect(fitmentCheckLine(verdict!)).toBe("Won't fit")
    expect(rows.find((row) => row.id === "bore" && row.verdict !== "wont")?.state).toBe("mismatch")
  })
})
