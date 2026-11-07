import { afterEach, describe, expect, it, vi } from "vitest"
import { catalogFromYearPages, catalogFailureMessage } from "@/lib/vehicles/brand-catalog"
import { pickerReducer } from "@/lib/vehicles/picker-state"
import { clearVpicCache, listBrandCatalog, listBrandMakes } from "@/lib/vehicles/vpic"
import { GET } from "@/app/api/vehicles/route"

const base = { year: "2016", make: "Ram", model: "1500", trim: "Laramie", trimsLoading: false }

afterEach(() => {
  clearVpicCache()
  delete process.env.VPIC_TIMEOUT_MS
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe("brand, model, then year", () => {
  it("unions GetModelsForMakeYear pages and keeps the newest years first", () => {
    const catalog = catalogFromYearPages([
      { year: 2018, names: ["Civic", "'34"] },
      { year: 2020, names: ["Civic", "Accord"] },
      { year: 2019, names: ["Civic"] },
    ])
    expect(catalog.map((item) => item.name)).toEqual(["Accord", "Civic"])
    expect(catalog.find((item) => item.name === "Civic")?.years).toEqual([2020, 2019, 2018])
    expect(catalog.find((item) => item.name === "F-150")).toBeUndefined()
  })

  it("clears model and year when the brand changes, and keeps both when the year changes", () => {
    const branded = pickerReducer(base, { type: "brand", make: "Ford" })
    expect(branded).toMatchObject({ make: "Ford", model: "", year: "", trim: "" })
    const modeled = pickerReducer({ ...base, year: "" }, { type: "brand-model", model: "Mustang" })
    expect(modeled.make).toBe("Ram")
    expect(modeled.model).toBe("Mustang")
    expect(modeled.year).toBe("")
    const dated = pickerReducer(modeled, { type: "brand-year", year: "2020" })
    expect(dated.make).toBe("Ram")
    expect(dated.model).toBe("Mustang")
    expect(dated.year).toBe("2020")
    expect(dated.trimsLoading).toBe(true)
    const legacy = pickerReducer(base, { type: "year", year: "2018" })
    expect(legacy.make).toBe("Ram")
    expect(legacy.model).toBe("")
  })

  it("asks for car and truck makes, then GetModelsForMakeYear, and caches the second read", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes("/GetMakesForVehicleType/car")) {
        return Response.json({ Results: [{ MakeId: 460, MakeName: "FORD" }, { MakeId: 474, MakeName: "HONDA" }] })
      }
      if (url.includes("/GetMakesForVehicleType/truck")) {
        return Response.json({ Results: [{ MakeId: 460, MakeName: "FORD" }, { MakeId: 467, MakeName: "RAM" }] })
      }
      if (url.includes("/GetModelsForMakeYear/make/Ford/modelyear/2020")) {
        return Response.json({ Results: [{ Model_Name: "Mustang" }, { Model_Name: "F-150" }] })
      }
      if (url.includes("/GetModelsForMakeYear/make/Ford/modelyear/2018")) {
        return Response.json({ Results: [{ Model_Name: "Mustang" }] })
      }
      return new Response("nope", { status: 404 })
    })
    vi.stubGlobal("fetch", fetchMock)
    const makes = await listBrandMakes()
    expect(makes.map((make) => make.name)).toEqual(["Ford", "Honda", "Ram"])
    expect(fetchMock.mock.calls.map((call) => String(call[0])).join("\n")).toContain("/GetMakesForVehicleType/car")
    expect(fetchMock.mock.calls.map((call) => String(call[0])).join("\n")).toContain("/GetMakesForVehicleType/truck")
    const models = await listBrandCatalog("Ford", [2020, 2018])
    expect(models.find((model) => model.name === "Mustang")?.years).toEqual([2020, 2018])
    expect(models.find((model) => model.name === "F-150")?.vehicleType).toBe("truck")
    const calls = fetchMock.mock.calls.length
    await listBrandCatalog("Ford", [2020, 2018])
    expect(fetchMock.mock.calls.length).toBe(calls)
  })

  it("times out a hung vPIC call and tells the picker to open manual entry", async () => {
    process.env.VPIC_TIMEOUT_MS = "40"
    vi.stubGlobal(
      "fetch",
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        return new Promise((_resolve, reject) => {
          const signal = init?.signal
          const abort = () => reject(Object.assign(new Error("timed out"), { name: "TimeoutError" }))
          if (signal?.aborted) abort()
          signal?.addEventListener("abort", abort)
        })
      }),
    )
    await expect(listBrandMakes()).rejects.toThrow(/unavailable|timed out/i)
    expect(catalogFailureMessage()).toMatch(/type the year, make, and model/i)
  })

  it("fetches each year once, shares an in-flight load, and does not cache a failed response", async () => {
    const years = [2020, 2019, 2018, 2017, 2016, 2015]
    const seen: number[] = []
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const year = Number(String(input).match(/modelyear\/(\d+)/)?.[1])
      seen.push(year)
      await new Promise((resolve) => setTimeout(resolve, 20))
      return Response.json({ Results: [{ Model_Name: "Civic" }] })
    })
    vi.stubGlobal("fetch", fetchMock)
    const catalog = await listBrandCatalog("Honda", years)
    expect([...seen].sort((a, b) => a - b)).toEqual([...years].sort((a, b) => a - b))
    expect(catalog.find((model) => model.name === "Civic")?.years.filter((year, index, all) => all.indexOf(year) !== index)).toEqual([])

    clearVpicCache()
    let calls = 0
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls += 1
        await new Promise((resolve) => setTimeout(resolve, 30))
        return Response.json({ Results: [{ Model_Name: "Civic" }] })
      }),
    )
    const [left, right] = await Promise.all([
      listBrandCatalog("Honda", [2020, 2019]),
      listBrandCatalog("Honda", [2020, 2019]),
    ])
    expect(calls).toBe(2)
    expect(left.find((model) => model.name === "Civic")?.years).toEqual([2020, 2019])
    expect(right.find((model) => model.name === "Civic")?.years).toEqual([2020, 2019])

    clearVpicCache()
    let attempts = 0
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        attempts += 1
        if (attempts === 1) return new Response("down", { status: 503 })
        return Response.json({ Results: [{ Model_Name: "Accord" }] })
      }),
    )
    await expect(listBrandCatalog("Honda", [2024])).rejects.toThrow(/unavailable/i)
    const recovered = await listBrandCatalog("Honda", [2024])
    expect(attempts).toBe(2)
    expect(recovered.map((model) => model.name)).toEqual(["Accord"])
  })

  it("proxies the brand list and falls back with a 502 when vPIC fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("down", { status: 503 })))
    const response = await GET(new Request("http://localhost/api/vehicles?order=brand"))
    expect(response.status).toBe(502)
    const body = await response.json()
    expect(body.error.code).toBe("vpic_failed")
  })
})
