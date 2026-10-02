import { readFileSync, readdirSync, statSync } from "fs"
import path from "path"
import { describe, expect, it } from "vitest"
import { getProduct } from "@/lib/catalog"
import { modGroups, offersForCategory } from "@/lib/mod-offers"
import { addedLine, enterReason, nextModsLabel, partChip, prefillFromDetection, primaryAction, suggestionLine, tileLine, type VehicleGuess } from "@/lib/studio-flow"
import { detectionFromModel, parseCachedDetection } from "@/lib/vision/detect"

const ram: VehicleGuess = {
  kind: "exterior",
  vehicleClass: "car",
  make: "Ram",
  model: "1500",
  year: 2020,
  yearMin: 2019,
  yearMax: 2024,
  trim: "Big Horn",
  body: "truck",
  color: "white",
  confidence: 0.86,
}

describe("guided studio", () => {
  it("walks photo, vehicle, mods, render, and parts with one next action", () => {
    const empty = { hasPhoto: false, vehicleConfirmed: false, modCount: 0, hasRender: false, detecting: false }
    expect(primaryAction(1, empty)).toMatchObject({ label: "Next: confirm vehicle", disabled: true })
    expect(enterReason(2, empty)).toMatch(/photo/i)
    const photo = { ...empty, hasPhoto: true, detecting: true }
    expect(primaryAction(2, photo).reason).toMatch(/checking/i)
    const confirmed = { ...photo, detecting: false, vehicleConfirmed: true }
    expect(primaryAction(2, confirmed)).toMatchObject({ label: "Next: pick mods", disabled: false })
    expect(primaryAction(3, confirmed)).toMatchObject({ label: "Next: render & compare", disabled: true })
    const mods = { ...confirmed, modCount: 2 }
    expect(primaryAction(3, mods)).toMatchObject({ label: "Next: render 2 mods", disabled: false })
    expect(nextModsLabel(1)).toBe("Next: render 1 mod")
    expect(primaryAction(4, mods)).toMatchObject({ label: "Render this build", disabled: false })
    expect(enterReason(5, mods)).toMatch(/render/i)
    const rendered = { ...mods, hasRender: true }
    expect(primaryAction(4, rendered).label).toBe("Next: get parts")
    expect(primaryAction(5, rendered).label).toBe("Share this look")
  })

  it("prefills a confident guess and only make and model when confidence is low", () => {
    expect(suggestionLine(ram)).toBe("We think this is a white 2020 Ram 1500 Big Horn. Correct?")
    expect(prefillFromDetection(ram)).toMatchObject({ year: 2020, make: "Ram", model: "1500", trim: "Big Horn", color: "white", kind: "exterior" })
    const low = { ...ram, confidence: 0.42, year: 2020, trim: "Big Horn", color: "white" }
    expect(suggestionLine(low)).toBe("We think this is a Ram 1500. Correct?")
    expect(prefillFromDetection(low)).toMatchObject({ year: null, make: "Ram", model: "1500", trim: "", color: "" })
    const range = { ...ram, year: null, confidence: 0.8 }
    expect(suggestionLine(range)).toContain("2019–2024 Ram 1500")
    expect(prefillFromDetection(range).year).toBeNull()
  })

  it("lists every mod group and a generic option when nothing specific fits", () => {
    const labels = modGroups().map((group) => group.label)
    for (const label of ["Wheels", "Tires", "Paint", "Wrap", "Tint", "Stance", "Body", "Lights", "Calipers", "Underglow", "Decals", "Fleet", "Seats", "Steering", "Headliner", "Carpet", "Audio"]) {
      expect(labels).toContain(label)
    }
    const carIds = modGroups("car").map((group) => group.id)
    const moto = modGroups("motorcycle")
    const motoLabels = moto.map((group) => group.label)
    expect(carIds).toContain("wheels")
    expect(carIds).not.toContain("mwheels")
    expect(carIds).not.toContain("exhaust")
    expect(moto.map((group) => group.id)).toContain("mwheels")
    expect(moto.map((group) => group.id)).not.toContain("wheels")
    expect(moto.map((group) => group.id)).not.toContain("tint")
    expect(motoLabels.filter((label) => label === "Seats")).toHaveLength(1)
    expect(motoLabels).not.toContain("Seats · motorcycle")
    expect(motoLabels).toContain("Exhaust")
    const unknown = { year: 2015, make: "Mazda", model: "MX-5", class: "car" as const, listed: true }
    const kits = offersForCategory("bodykit", unknown)
    expect(kits.some((item) => item.id === "generic-bodykit")).toBe(true)
    expect(kits.some((item) => item.id === "custom-bodykit")).toBe(true)
    expect(getProduct("generic-wheels")?.model).toMatch(/multi-spoke 20/)
    expect(getProduct("custom-wheels")?.model).toBe("Describe your mod")
    const wheels = offersForCategory("wheels", unknown)
    expect(wheels.some((item) => item.id === "enkei-rpf1")).toBe(true)
    expect(wheels.some((item) => item.id === "generic-wheels")).toBe(false)
    expect(wheels.some((item) => item.id === "custom-wheels")).toBe(true)
  })

  it("names an added part for the toast and the category tile", () => {
    const generic = { id: "generic-wheels", brand: "Generic", model: "Black multi-spoke 20 in", category: "wheels" }
    expect(partChip(generic)).toBe('20" black')
    expect(addedLine(partChip(generic))).toBe('Added: 20" black')
    expect(addedLine("All-season tire")).toBe("Added: All-season tire")
    expect(tileLine(['20" black'])).toBe('20" black')
    expect(tileLine(['20" black', "Enkei RPF1"])).toBe("Enkei RPF1 +1")
    expect(tileLine([])).toBe("Add")
    const named = partChip({ id: "enkei-rpf1", brand: "Enkei", model: "RPF1", category: "wheels", finish: "Gold" })
    expect(named).toBe("Enkei RPF1 Gold")
    expect(addedLine(named)).toBe("Added: Enkei RPF1 Gold")
  })

  it("caches a detection payload for the same upload", () => {
    const detection = {
      source: "openai" as const,
      ...detectionFromModel({
        kind: "exterior",
        vehicleClass: "car",
        make: "Ram",
        model: "1500",
        year: 2020,
        trim: "Big Horn",
        body: "truck",
        color: "white",
        confidence: 0.9,
        yearMin: 2019,
        yearMax: 2024,
      }),
      note: "cached",
    }
    expect(parseCachedDetection(JSON.stringify(detection))?.model).toBe("1500")
    expect(parseCachedDetection(null)).toBeNull()
    expect(parseCachedDetection("{")).toBeNull()
  })
})

describe("owner copy", () => {
  it("does not use the same-plate or same-truck lines", () => {
    const banned = ["same plate", "same truck", "same motorcycle", "license plate stays", "the car does not", "only the vehicle changes", "same photo. real parts", "the part changes"]
    const files = walk("app").concat(walk("components"), ["README.md", "data/catalog.json"])
    const hits: string[] = []
    for (const file of files) {
      if (!/\.(tsx|ts|md|json)$/.test(file)) continue
      const text = readFileSync(file, "utf8").toLowerCase()
      for (const phrase of banned) {
        if (text.includes(phrase)) hits.push(`${file}: ${phrase}`)
      }
    }
    expect(hits).toEqual([])
  })
})

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) return walk(full)
    return [full]
  })
}
