import { describe, expect, it, vi } from "vitest"
import {
  bodyFromSpec,
  displayMake,
  displayTrim,
  filterTrimsForModel,
  groupMakes,
  isJunkMake,
  isJunkModel,
  parseMakes,
  parseModels,
  parseTrims,
  POPULAR_MAKES,
} from "@/lib/vehicles/vpic"
import { bodyStyleFor, sampleFor } from "@/lib/vehicles/samples"
import {
  catalogReady,
  missingSampleCopy,
  parseVehicleYear,
  pickerReducer,
  trimMenuLabel,
} from "@/lib/vehicles/picker-state"
import { brandsForSection, showWheelFitCopy } from "@/lib/catalog"
import { catalog } from "@/lib/catalog"
import { fitSortRank } from "@/lib/fitment/badge"
import { acceptEditQa, pipelineAttemptLimit } from "@/lib/ai/pipeline"
import { chatCostUsd } from "@/lib/ai/cost"
import { costLogLine, logCostEvent } from "@/lib/ai/cost-log"
import { settleVariants } from "@/lib/render-variants"
import { compareSource, lookTitle, MOBILE_BAR_CLEARANCE, MOBILE_PICKER_FIRST, MOBILE_SAMPLES_SECOND, sliderIdentity } from "@/lib/studio-layout"
import { detectionFromModel, VISION_SYSTEM_PROMPT } from "@/lib/vision/detect"
import { detectionForUpload } from "@/lib/studio-layout"
import { isInteriorBuildRequest, planInteriorBuild } from "@/lib/assistant/tools"
import { runAssistant } from "@/lib/assistant/run"

describe("vehicle picker lists", () => {
  it("keeps canonical make casing", () => {
    expect(displayMake("BMW")).toBe("BMW")
    expect(displayMake("GMC")).toBe("GMC")
    expect(displayMake("MCLAREN")).toBe("McLaren")
    expect(displayMake("MERCEDES-BENZ")).toBe("Mercedes-Benz")
    const makes = parseMakes({
      Results: [
        { MakeId: 1, MakeName: "BMW" },
        { MakeId: 2, MakeName: "GMC" },
        { MakeId: 3, MakeName: "MCLAREN" },
        { MakeId: 4, MakeName: "MERCEDES-BENZ" },
        { MakeId: 5, MakeName: "1955 CUSTOM BELAIR" },
      ],
    })
    expect(makes.map((make) => make.name)).toEqual(["BMW", "GMC", "McLaren", "Mercedes-Benz"])
    expect(makes.some((make) => isJunkMake(make.name))).toBe(false)
  })

  it("puts a Popular group first and drops junk makes", () => {
    expect(isJunkMake("1955 Custom Belair")).toBe(true)
    const grouped = groupMakes(
      parseMakes({
        Results: [
          { MakeId: 9, MakeName: "1955 CUSTOM BELAIR" },
          { MakeId: 2, MakeName: "BMW" },
          { MakeId: 3, MakeName: "FORD" },
          { MakeId: 4, MakeName: "HONDA" },
          { MakeId: 5, MakeName: "SAAB" },
        ],
      }),
    )
    expect(grouped.popular.map((make) => make.name)).toEqual(["Ford", "Honda", "BMW"])
    expect(grouped.makes.map((make) => make.name)).toEqual(["Saab"])
    expect(grouped.popular[0]?.name).toBe(POPULAR_MAKES[0])
    expect(JSON.stringify(grouped)).not.toContain("Belair")
  })

  it("drops junk model names", () => {
    expect(isJunkModel("'34")).toBe(true)
    const models = parseModels({ Results: [{ Model_Name: "'34" }, { Model_Name: "Mustang" }, { Model_Name: "911" }] }, "passenger car")
    expect(models.map((model) => model.name)).toEqual(["911", "Mustang"])
  })

  it("maps cab and convertible trims and hides vans on a pickup", () => {
    expect(bodyFromSpec("QUAD CAB 4WD")).toBe("truck")
    expect(bodyFromSpec("DOUBLE CAB")).toBe("truck")
    expect(bodyFromSpec("ACCESS CAB")).toBe("truck")
    expect(bodyFromSpec("CONVERTIBLE")).toBe("convertible")
    expect(bodyFromSpec("ADVANTAGE")).toBeNull()
    const trims = parseTrims({
      Results: [
        { Specs: [{ Name: "Model", Value: "SLT QUAD CAB 4WD" }] },
        { Specs: [{ Name: "Model", Value: "PROMASTER 1500 CARGO VAN" }] },
        { Specs: [{ Name: "Model", Value: "LARAMIE CREW CAB" }] },
      ],
    })
    expect(trims.find((trim) => trim.body === "truck")?.name).toBe("SLT Quad Cab 4WD")
    expect(displayTrim("SLT QUAD CAB 4WD")).toBe("SLT Quad Cab 4WD")
    expect(displayTrim("CIVIC LX 2DR COUPE")).toBe("Civic LX 2-door Coupe")
    const pickup = filterTrimsForModel("1500", trims)
    expect(pickup.map((trim) => trim.name)).toEqual(["SLT Quad Cab 4WD", "Laramie Crew Cab"])
    expect(pickup.some((trim) => /promaster|van/i.test(trim.name))).toBe(false)
    expect(filterTrimsForModel("Civic", trims)).toHaveLength(3)
  })

  it("resets picker state without wiping the make or keeping a stale trim", () => {
    const withTrim = { year: "2016", make: "Ram", model: "1500", trim: "Laramie Crew Cab", trimsLoading: false }
    const nextYear = pickerReducer(withTrim, { type: "year", year: "2018" })
    expect(nextYear.make).toBe("Ram")
    expect(nextYear.model).toBe("")
    expect(nextYear.trim).toBe("")
    const nextModel = pickerReducer(withTrim, { type: "model", model: "2500" })
    expect(nextModel.trim).toBe("")
    expect(nextModel.trimsLoading).toBe(true)
    expect(catalogReady(nextModel)).toBe(true)
    expect(catalogReady(nextYear)).toBe(false)
    expect(trimMenuLabel({ loading: true, count: 0 })).toBe("Loading trims…")
    expect(trimMenuLabel({ loading: false, count: 0 })).toBe("No trim list for this model")
    expect(missingSampleCopy("unknown")).not.toContain("a this")
    expect(missingSampleCopy("van")).toContain("minivan")
  })
})

describe("body styles and the cabin sample", () => {
  it("classifies hatches and minivans from the model name", () => {
    expect(bodyStyleFor({ vehicleType: "passenger car", model: "Fit" })).toBe("hatch")
    expect(bodyStyleFor({ vehicleType: "mpv", model: "C-HR" })).toBe("hatch")
    expect(bodyStyleFor({ vehicleType: "passenger car", model: "Prius" })).toBe("hatch")
    expect(bodyStyleFor({ vehicleType: "mpv", model: "Odyssey" })).toBe("van")
    expect(bodyStyleFor({ vehicleType: "mpv", model: "Sienna" })).toBe("van")
    expect(bodyStyleFor({ model: "1500", trim: "Quad Cab", body: bodyFromSpec("QUAD CAB") })).toBe("truck")
    expect(bodyStyleFor({ body: "convertible" })).toBe("convertible")
    expect(bodyStyleFor({ model: "RAV4" })).toBe("suv")
  })

  it("uses a credited Golf GTI interior instead of an exterior stand-in", () => {
    const cabin = sampleFor("sedan", "interior")
    expect(cabin?.src).toBe("/samples/golf-gti-interior.jpg")
    expect(cabin?.note).toContain("CC BY-SA 4.0")
    expect(cabin?.note).toContain("Berlin tommy")
    expect(cabin?.note).toContain("Golf")
    expect(cabin?.src).not.toContain("cabin.jpg")
    expect(sampleFor("convertible", "exterior")).toBeNull()
    expect(sampleFor("truck", "interior")?.src).toBe("/samples/golf-gti-interior.jpg")
  })
})

describe("interior studio behavior", () => {
  it("sorts wheel badges Fits, then spacers or mods, then Won't fit", () => {
    expect(fitSortRank("fits")).toBeLessThan(fitSortRank("mods"))
    expect(fitSortRank("mods")).toBeLessThan(fitSortRank("wont"))
    const order = ["wont", "fits", "mods"] as const
    expect([...order].sort((a, b) => fitSortRank(a) - fitSortRank(b))).toEqual(["fits", "mods", "wont"])
  })

  it("scopes interior brand chips to the section and hides wheel-fit copy", () => {
    const interior = catalog.products.filter((product) => product.category === "interior")
    const steering = brandsForSection(interior, "steering")
    expect(steering).toContain("MOMO")
    expect(steering).not.toContain("Coverking")
    expect(brandsForSection(interior, "seats")).toContain("Coverking")
    expect(showWheelFitCopy("wheels")).toBe(true)
    expect(showWheelFitCopy("interior")).toBe(false)
  })

  it("retries a faint interior edit and keeps a visible cabin change", () => {
    const previous = process.env.PIPELINE_MAX_ATTEMPTS
    process.env.PIPELINE_MAX_ATTEMPTS = "2"
    expect(pipelineAttemptLimit("interior")).toBe(2)
    expect(pipelineAttemptLimit("upholstery")).toBe(2)
    expect(pipelineAttemptLimit("wheels")).toBe(2)
    expect(pipelineAttemptLimit("steering")).toBe(2)
    if (previous == null) delete process.env.PIPELINE_MAX_ATTEMPTS
    else process.env.PIPELINE_MAX_ATTEMPTS = previous
    expect(acceptEditQa({ inside: 1, outside: 0 }, "interior").ok).toBe(false)
    expect(acceptEditQa({ inside: 1, outside: 0 }, "interior", 0.02).ok).toBe(true)
    expect(acceptEditQa({ inside: 1, outside: 0 }, "audio").ok).toBe(true)
    expect(acceptEditQa({ inside: 1, outside: 0 }, "wheels").ok).toBe(false)
    expect(acceptEditQa({ inside: 12, outside: 40 }, "interior").ok).toBe(false)
  })

  it("treats an empty year as missing", () => {
    expect(parseVehicleYear("")).toBeNull()
    expect(parseVehicleYear("0")).toBeNull()
    expect(parseVehicleYear(0)).toBeNull()
    expect(parseVehicleYear("2018")).toBe(2018)
  })

  it("hides a front angle on a cabin classification and still reads a visible model", () => {
    expect(VISION_SYSTEM_PROMPT).toContain("steering-wheel badge")
    expect(VISION_SYSTEM_PROMPT).toContain("angle to unknown")
    const cabin = detectionFromModel({
      kind: "interior",
      angle: "front",
      vehicleClass: "car",
      make: "Volkswagen",
      model: "Golf GTI",
      year: 2008,
    })
    expect(cabin.angle).toBe("unknown")
    expect(cabin.headOn).toBe(false)
    expect(cabin.make).toBe("Volkswagen")
    expect(cabin.model).toBe("Golf GTI")
    const marked = detectionForUpload("interior", {
      source: "local",
      kind: "exterior",
      angle: "front",
      headOn: true,
      vehicleClass: null,
      make: null,
      model: null,
      year: null,
      note: "local",
    })
    expect(marked.kind).toBe("interior")
    expect(marked.angle).toBe("unknown")
    expect(marked.headOn).toBe(false)
    expect(detectionFromModel({ kind: "interior", year: 0 }).year).toBeNull()
    expect(detectionFromModel({ kind: "interior", year: "" }).year).toBeNull()
  })

  it("resets the slider identity and can compare a stack to the original photo", () => {
    const parent = compareSource({
      beforeUrl: "/api/media/parent",
      originalUrl: "/api/uploads/photo",
      parentRenderId: "parent",
      compareOriginal: false,
    })
    const original = compareSource({
      beforeUrl: "/api/media/parent",
      originalUrl: "/api/uploads/photo",
      parentRenderId: "parent",
      compareOriginal: true,
    })
    expect(parent).toEqual({ url: "/api/media/parent", label: "Previous step" })
    expect(original).toEqual({ url: "/api/uploads/photo", label: "Original" })
    expect(sliderIdentity("render-2", original.url)).not.toBe(sliderIdentity("render-2", parent.url))
    expect(lookTitle([{ label: "Enkei RPF1" }, { label: "MOMO Prototipo" }])).toBe("Enkei RPF1 · MOMO Prototipo")
    expect(lookTitle([])).toBe("This look")
  })

  it("keeps the picker above the samples on mobile and clears the bottom bar", () => {
    expect(MOBILE_PICKER_FIRST.startsWith("order-1")).toBe(true)
    expect(MOBILE_SAMPLES_SECOND.startsWith("order-2")).toBe(true)
    expect(MOBILE_BAR_CLEARANCE).toContain("pb-28")
  })

  it("logs vision and assistant token costs", () => {
    const cost = chatCostUsd("gpt-4.1-mini", { prompt_tokens: 1000, completion_tokens: 500 })
    expect(cost.usd).toBe(0.0012)
    expect(chatCostUsd("gpt-4.1-mini", null).usd).toBeNull()
    expect(chatCostUsd("unknown-model", { prompt_tokens: 10, completion_tokens: 10 }).usd).toBeNull()
    const line = costLogLine("vision_cost", { usd: cost.usd, note: cost.note })
    expect(line).toContain("vision_cost")
    expect(line).toContain("0.0012")
    const spy = vi.spyOn(console, "log").mockImplementation(() => undefined)
    logCostEvent("assistant_cost", { source: "local", usd: 0, note: "local catalog, no provider call" })
    expect(String(spy.mock.calls.at(-1)?.[0])).toContain("assistant_cost")
    spy.mockRestore()
  })

  it("renders variants one at a time and keeps a finished one", async () => {
    let running = 0
    let peak = 0
    const settled = await settleVariants(2, async () => {
      running += 1
      peak = Math.max(peak, running)
      await new Promise((resolve) => setTimeout(resolve, 20))
      running -= 1
      return "ok"
    })
    expect(peak).toBe(1)
    expect(settled.rows).toEqual(["ok", "ok"])
    let calls = 0
    const partial = await settleVariants(2, async () => {
      calls += 1
      if (calls === 1) throw new Error("second failed")
      return "kept"
    })
    expect(partial.rows).toEqual(["kept"])
    expect(partial.errors).toHaveLength(1)
  })
})

describe("interior build assistant", () => {
  it("assembles steering, shift knob, seats, and lighting under $800", async () => {
    const build = planInteriorBuild({ query: "sporty red-accent interior under $800", budgetUsd: 800 })
    expect(build.lines.map((line) => line.section)).toEqual(["steering", "shifter", "seats", "ambient"])
    expect(build.lines.map((line) => line.productId)).toEqual(["nrg-flat-bottom", "raceseng-contour", "ekr-black-red", "govee-amber"])
    expect(build.totalLowUsd).toBe(425)
    expect(build.note).toContain("Listed floors add up to $425")
    expect(build.note).toContain("steering wheel")
    expect(build.note).toContain("shift knob")
    expect(build.note).toContain("seats")
    expect(build.note).toContain("lighting")
    expect(isInteriorBuildRequest("sporty red-accent interior under $800")).toBe(true)

    const previous = process.env.OPENAI_API_KEY
    delete process.env.OPENAI_API_KEY
    const events = []
    for await (const event of runAssistant({
      messages: [{ role: "user", content: "sporty red-accent interior under $800" }],
    })) {
      events.push(event)
    }
    if (previous) process.env.OPENAI_API_KEY = previous
    const text = events.filter((event) => event.type === "text").map((event) => (event.type === "text" ? event.delta : "")).join(" ")
    expect(text).toContain("Listed floors add up to $425")
    expect(text).not.toMatch(/^Catalog matches:.*seat covers only/)
    const suggestions = events.find((event) => event.type === "suggestions")
    expect(suggestions && suggestions.type === "suggestions" ? suggestions.suggestions : []).toHaveLength(4)
  })

  it("keeps an exterior budget request out of the cabin build", async () => {
    expect(isInteriorBuildRequest("aggressive JDM under $1500")).toBe(false)
    const previous = process.env.OPENAI_API_KEY
    delete process.env.OPENAI_API_KEY
    const events = []
    for await (const event of runAssistant({
      messages: [{ role: "user", content: "aggressive JDM under $1500" }],
      kind: "exterior",
    })) {
      events.push(event)
    }
    for await (const event of runAssistant({
      messages: [{ role: "user", content: "sporty red-accent interior under $800" }],
      kind: "exterior",
    })) {
      events.push(event)
    }
    if (previous) process.env.OPENAI_API_KEY = previous
    const text = events.filter((event) => event.type === "text").map((event) => (event.type === "text" ? event.delta : "")).join(" ")
    expect(text).not.toContain("Listed floors add up to $425")
    expect(text.toLowerCase()).not.toContain("steering wheel")
  })
})
