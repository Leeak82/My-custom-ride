import { describe, expect, it } from "vitest"
import {
  CARGO_BAYS,
  CARGO_ESTIMATE_NOTE,
  audioBox,
  audioFit,
  boxFitsBay,
  cargoBaysForBody,
  recommendBoxes,
} from "@/lib/audio/fitment"
import { categoryForCabinRegion, parseCabinRegion } from "@/lib/cabin"
import { getProduct, interiorSection, validateCatalog } from "@/lib/catalog"
import { pipelineAttemptLimit } from "@/lib/ai/pipeline"
import { INTRO_RENDERS, PLANS } from "@/lib/plans"
import { buildEditPrompt } from "@/lib/prompt"
import { findShops } from "@/lib/shops"
import { detectionFromModel, VISION_SYSTEM_PROMPT } from "@/lib/vision/detect"

describe("subwoofer fitment", () => {
  it("marks every cargo opening as an estimate", () => {
    for (const bay of Object.values(CARGO_BAYS)) expect(bay.estimate).toBe(true)
    expect(CARGO_ESTIMATE_NOTE.toLowerCase()).toContain("estimate")
    expect(CARGO_ESTIMATE_NOTE.toLowerCase()).toContain("not an oem")
  })

  it("rejects a 15 inch ported box under a seat and accepts the thin 8 inch box", () => {
    const under = [CARGO_BAYS["truck-under-seat"]]
    const big = audioBox("audio-skar-ar1x15v")!
    const thin = audioBox("audio-kicker-48tcwrt82")!
    expect(big.outer).toBeTruthy()
    expect(boxFitsBay(big.outer!, under[0])).toBe(false)
    const missed = audioFit(big, under)
    expect(missed.status).toBe("wont")
    expect(missed.estimate).toBe(true)
    expect(missed.note).toContain("Estimate")
    const fitted = audioFit(thin, under)
    expect(fitted.status).toBe("fits")
    expect(fitted.estimate).toBe(true)
    expect(fitted.note).toContain("Estimate")
  })

  it("fits the published 12 inch ported box in the sedan trunk estimate", () => {
    const fit = audioFit(audioBox("audio-skar-sk1x12v")!, cargoBaysForBody("sedan"))
    expect(fit.status).toBe("fits")
    expect(fit.bays[0]?.bay.estimate).toBe(true)
  })

  it("hides a vehicle-specific box on the wrong vehicle and does not invent its outer size", () => {
    const tacoma = audioBox("audio-jl-tacoma-stealth")!
    expect(tacoma.outer).toBeNull()
    const honda = recommendBoxes({
      inches: 10,
      enclosure: "under-seat",
      bays: cargoBaysForBody("truck"),
      vehicle: { make: "Honda", model: "Civic", year: 2018, listed: true, class: "car" },
    })
    expect(honda.map((row) => row.box.productId)).not.toContain("audio-jl-tacoma-stealth")
    const truck = recommendBoxes({
      inches: 10,
      enclosure: "under-seat",
      bays: [],
      vehicle: { make: "Toyota", model: "Tacoma", year: 2018, listed: true, class: "car" },
    })
    expect(truck.map((row) => row.box.productId)).toContain("audio-jl-tacoma-stealth")
    expect(truck[0]?.fit.status).toBe("listed")
    expect(truck[0]?.fit.estimate).toBe(false)
    expect(truck[0]?.fit.note.toLowerCase()).toContain("not the cargo estimate")
    const wrongCab = recommendBoxes({
      inches: 12,
      enclosure: "side-panel",
      bays: cargoBaysForBody("suv"),
      vehicle: { make: "Toyota", model: "Tacoma", year: 2018, listed: true, class: "car" },
    })
    expect(wrongCab).toHaveLength(0)
    const runner = recommendBoxes({
      inches: 12,
      enclosure: "side-panel",
      bays: cargoBaysForBody("suv"),
      vehicle: { make: "Toyota", model: "4Runner", year: 2018, listed: true, class: "car" },
    })
    expect(runner[0]?.fit.status).toBe("fits")
    expect(runner[0]?.fit.estimate).toBe(true)
  })
})

describe("headliner, floor, and cargo recognition", () => {
  it("locks the rest of the photo in the headliner, carpet, and sub prompts", () => {
    const head = buildEditPrompt({ product: getProduct("uph-alcantara-headliner")!, options: {} })
    expect(head).toContain("Change only the headliner")
    expect(head).toContain("Do not reupholster the seats")
    const stars = buildEditPrompt({ product: getProduct("uph-starlight-sedan")!, options: {} })
    expect(stars).toContain("fiber-optic")
    expect(stars).toContain("Do not reupholster the seats")
    const suede = buildEditPrompt({ product: getProduct("uph-suede-headliner")!, options: {} })
    expect(suede).toContain("headliner")
    expect(suede).not.toContain("fiber-optic points")
    const carpet = buildEditPrompt({
      product: getProduct("uph-acc-civic-carpet")!,
      options: { finish: "835 Firethorn" },
    })
    expect(carpet).toContain("floor covering")
    expect(carpet).toContain("835 Firethorn")
    expect(carpet).toContain("Do not reupholster the seats")
    expect(carpet).toContain("headliner")
    const sub = buildEditPrompt({ product: getProduct("audio-skar-sk1x12v")!, options: {} })
    expect(sub).toContain("visible trunk")
    expect(sub).toContain("do not invent")
    expect(sub).toContain("Keep the seats, dash, headliner")
  })

  it("reads headliner, carpet, and trunk from the classifier", () => {
    expect(VISION_SYSTEM_PROMPT).toContain("cabinRegion")
    expect(VISION_SYSTEM_PROMPT).toContain("headliner")
    expect(VISION_SYSTEM_PROMPT).toContain("trunk")
    const trunk = detectionFromModel({ kind: "interior", cabinRegion: "trunk", angle: "front" })
    expect(trunk.kind).toBe("interior")
    expect(trunk.cabinRegion).toBe("trunk")
    expect(trunk.angle).toBe("unknown")
    expect(detectionFromModel({ kind: "exterior", cabinRegion: "headliner" }).cabinRegion).toBeNull()
    expect(parseCabinRegion("carpet", "interior")).toBe("carpet")
    expect(parseCabinRegion("floor", "interior")).toBe("carpet")
    expect(categoryForCabinRegion("headliner")).toEqual({ category: "upholstery", section: "headliner" })
    expect(categoryForCabinRegion("carpet")).toEqual({ category: "upholstery", section: "floor" })
    expect(categoryForCabinRegion("trunk")).toEqual({ category: "audio", section: "cargo" })
    expect(interiorSection(getProduct("uph-silver-lining-headliner")!)).toBe("headliner")
    expect(interiorSection(getProduct("uph-weathertech-civic-2022")!)).toBe("floor")
    expect(interiorSection(getProduct("audio-jl-cs112lg-tw3")!)).toBe("cargo")
  })

  it("searches car audio shops and does not invent one", async () => {
    const previous = process.env.GOOGLE_PLACES_API_KEY
    delete process.env.GOOGLE_PLACES_API_KEY
    const audio = await findShops({ zip: "78704", kind: "audio" })
    expect(audio.shops.map((shop) => shop.name)).not.toContain("Northline Tint & Wrap")
    expect(audio.note).toContain("No car audio shops are listed yet")
    expect(audio.note.toLowerCase()).toContain("car audio")
    const wheels = await findShops({ zip: "78704", kind: "not-a-kind" })
    expect(wheels.note.toLowerCase()).not.toContain("car audio")
    if (previous) process.env.GOOGLE_PLACES_API_KEY = previous
  })

  it("keeps the same credit prices", () => {
    expect(INTRO_RENDERS).toBe(5)
    expect(PLANS.driver.monthlyCents).toBe(999)
    expect(PLANS.driver.annualCents).toBe(9990)
    expect(PLANS.pro.monthlyCents).toBe(1999)
    expect(PLANS.pro.annualCents).toBe(19990)
    expect(PLANS.business.monthlyCents).toBe(4900)
    expect(PLANS.business.annualCents).toBe(49000)
    expect(pipelineAttemptLimit("audio")).toBe(1)
    expect(validateCatalog()).toEqual([])
  })
})
