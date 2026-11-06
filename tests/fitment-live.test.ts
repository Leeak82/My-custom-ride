import { afterEach, describe, expect, it, vi } from "vitest"
import { prisma } from "@/lib/db"
import { fitmentBadge } from "@/lib/fitment/badge"
import { lookupFitment, parseList, parseWheelSizePayload, WHEEL_SIZE_LIST_CACHE_MS } from "@/lib/fitment"
import { compatibilityFlag } from "@/lib/compatibility"
import { getProduct, productMatchesVehicle } from "@/lib/catalog"
import { normalizeVin, parseVinValues } from "@/lib/vehicles/vpic"
import { pickerReducer } from "@/lib/vehicles/picker-state"

const liveBody = {
  data: [
    {
      trim: "LX",
      technical: { bolt_pattern: "5x114.3", centre_bore: "64.1" },
      wheels: [
        { is_stock: true, front: { rim_diameter: 16, rim_offset: 45, tire: "215/55R16 94H" }, rear: { tire: "215/55R16" } },
        { is_stock: false, front: { rim_diameter: 18, rim_offset: 35, tire: "225/40ZR18" } },
      ],
    },
    {
      trim: "Type R",
      technical: { bolt_pattern: "5x120", centre_bore: "64.1" },
      wheels: [{ is_stock: true, front: { rim_diameter: 20, rim_offset: 60, tire: "245/30R20" } }],
    },
  ],
}

afterEach(() => {
  vi.unstubAllGlobals()
  delete process.env.WHEEL_SIZE_API_KEY
})

describe("wheel-size lookup", () => {
  it("parses trim, plus sizes, offset, and tire sizes from a mocked payload", () => {
    const spec = parseWheelSizePayload(liveBody, { year: 2018, make: "Honda", model: "Civic", trim: "LX" })
    expect(spec?.source).toBe("wheel-size")
    expect(spec?.boltPattern).toBe("5x114.3")
    expect(spec?.centerBore).toBe(64.1)
    expect(spec?.diameters).toEqual([16])
    expect(spec?.plusDiameters).toEqual([18])
    expect(spec?.offsetMin).toBe(45)
    expect(spec?.offsetMax).toBe(45)
    expect(spec?.tireSizes).toEqual(["215/55R16"])
    expect(spec?.plusTireSizes).toEqual(["225/40R18"])
    expect(fitmentBadge({ productId: "enkei-rpf1", size: "16x8", spec })?.label).toBe("Bolt pattern and size match, clearance not verified")
    expect(fitmentBadge({ productId: "enkei-rpf1", size: "18x9.5", spec })?.status).toBe("partial")
    expect(fitmentBadge({ productId: "method-mr305", size: "18x9", spec })?.label).toBe("Won't fit")
    expect(fitmentBadge({ productId: "tire-size", size: "215/55R16", spec })?.status).toBe("fits")
    expect(fitmentBadge({ productId: "tire-size", size: "225/40R18", spec })?.status).toBe("mods")
    expect(fitmentBadge({ productId: "tire-size", size: "305/50R22", spec })?.status).toBe("wont")
  })

  it("caches only make, model, year, and trim lists, and searches again on each action", async () => {
    const input = { year: 2018, make: "Honda", model: "Civic", trim: "LX" }
    await prisma.fitmentCache.deleteMany({ where: { key: { startsWith: "list:" } } })
    process.env.WHEEL_SIZE_API_KEY = "test-key"
    const fetchMock = vi.fn(async (url: string) => {
      const href = String(url)
      if (href.includes("/search/by_model/")) return new Response(JSON.stringify(liveBody), { status: 200 })
      if (href.includes("/makes/")) return new Response(JSON.stringify({ data: [{ slug: "honda", name: "Honda" }] }), { status: 200 })
      if (href.includes("/models/")) return new Response(JSON.stringify({ data: [{ slug: "civic", name: "Civic" }] }), { status: 200 })
      if (href.includes("/years/")) return new Response(JSON.stringify({ data: [{ slug: "2018", name: "2018" }] }), { status: 200 })
      if (href.includes("/modifications/")) return new Response(JSON.stringify({ data: [{ slug: "lx2018ab", name: "LX", trim: "LX" }] }), { status: 200 })
      return new Response("no", { status: 404 })
    })
    vi.stubGlobal("fetch", fetchMock)
    const first = await lookupFitment(input)
    const second = await lookupFitment(input)
    const calls = fetchMock.mock.calls.map((call) => String(call[0]))
    const searches = calls.filter((href) => href.includes("/search/by_model/"))
    expect(searches).toHaveLength(2)
    const search = new URL(searches[0])
    expect(search.searchParams.get("make")).toBe("honda")
    expect(search.searchParams.get("model")).toBe("civic")
    expect(search.searchParams.get("year")).toBe("2018")
    expect(search.searchParams.get("modification")).toBe("lx2018ab")
    expect(search.searchParams.get("region")).toBe("usdm")
    expect(search.searchParams.get("user_key")).toBe("test-key")
    expect(calls.filter((href) => href.includes("/makes/"))).toHaveLength(1)
    expect(calls.filter((href) => href.includes("/modifications/"))).toHaveLength(1)
    expect(first.boltPattern).toBe("5x114.3")
    expect(second.plusDiameters).toEqual([18])
    const rows = await prisma.fitmentCache.findMany({ where: { key: { startsWith: "list:" } } })
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.every((row) => row.key.startsWith("list:"))).toBe(true)
    for (const row of rows) {
      expect(row.payload).not.toContain("test-key")
      expect(row.payload).not.toContain("bolt_pattern")
      expect(JSON.parse(row.payload).kind).toBe("list")
      expect(row.expiresAt.getTime() - row.fetchedAt.getTime()).toBeGreaterThan(WHEEL_SIZE_LIST_CACHE_MS - 5000)
    }
    fetchMock.mockImplementation(async (url: string) => {
      const href = String(url)
      if (href.includes("/search/by_model/")) return new Response("no", { status: 500 })
      return new Response(JSON.stringify({ data: [] }), { status: 200 })
    })
    await prisma.fitmentCache.deleteMany({ where: { key: { startsWith: "list:" } } })
    const fallback = await lookupFitment(input)
    expect(fallback.source).toBe("estimated")
    expect(fallback.boltPattern).toBe("5x114.3")
    expect(fallback.note).toContain("curated OEM estimate")
    expect(fallback.note.toLowerCase()).not.toContain("wheel-size")
    expect(fallback.note).not.toContain("HTTP")
    delete process.env.WHEEL_SIZE_API_KEY
    const quiet = await lookupFitment({ year: 2018, make: "Honda", model: "S2000" })
    expect(quiet.source).toBe("none")
    expect(quiet.note).toContain("not available right now")
  })

  it("loads plus sizes from upsteps and does not cache that response", async () => {
    const input = { year: 2018, make: "Honda", model: "Civic", trim: "LX" }
    await prisma.fitmentCache.deleteMany({ where: { key: { startsWith: "list:" } } })
    process.env.WHEEL_SIZE_API_KEY = "test-key"
    const searchBody = {
      data: [
        {
          trim: "LX",
          technical: { bolt_pattern: "5x114.3", centre_bore: "64.1" },
          wheels: [
            {
              is_stock: true,
              front: { rim_diameter: 16, rim_width: 6.5, rim_offset: 45, tire: "215/55R16", tire_width: 215, tire_aspect_ratio: 55 },
            },
          ],
        },
      ],
    }
    const upstepBody = {
      data: [
        { is_oe: true, step: 0, tire: { designation: "215/55R16" }, rim: { diameter: 16 } },
        { is_oe: false, step: 1, tire: { designation: "225/45R17" }, rim: { diameter: 17 } },
        { is_oe: false, step: 2, tire: { designation: "225/40ZR18" }, rim: { diameter: 18 } },
      ],
    }
    const fetchMock = vi.fn(async (url: string) => {
      const href = String(url)
      if (href.includes("/search/by_model/")) return new Response(JSON.stringify(searchBody), { status: 200 })
      if (href.includes("/upsteps/")) return new Response(JSON.stringify(upstepBody), { status: 200 })
      if (href.includes("/makes/")) return new Response(JSON.stringify({ data: [{ slug: "honda", name: "Honda" }] }), { status: 200 })
      if (href.includes("/models/")) return new Response(JSON.stringify({ data: [{ slug: "civic", name: "Civic" }] }), { status: 200 })
      if (href.includes("/years/")) return new Response(JSON.stringify({ data: [{ slug: 2018, name: 2018 }] }), { status: 200 })
      if (href.includes("/modifications/")) return new Response(JSON.stringify({ data: [{ slug: "lx2018ab", trim: "LX", name: "LX" }] }), { status: 200 })
      return new Response("no", { status: 404 })
    })
    vi.stubGlobal("fetch", fetchMock)
    const first = await lookupFitment(input)
    const second = await lookupFitment(input)
    const calls = fetchMock.mock.calls.map((call) => String(call[0]))
    const upsteps = calls.filter((href) => href.includes("/upsteps/"))
    expect(upsteps).toHaveLength(2)
    const query = new URL(upsteps[0])
    expect(query.searchParams.get("rim_diameter")).toBe("16")
    expect(query.searchParams.get("rim_width")).toBe("6.5")
    expect(query.searchParams.get("rim_offset")).toBe("45")
    expect(query.searchParams.get("section_width")).toBe("215")
    expect(query.searchParams.get("aspect_ratio")).toBe("55")
    expect(query.searchParams.get("steps_min")).toBe("1")
    expect(query.searchParams.get("steps_max")).toBe("3")
    expect(first.plusDiameters).toEqual([17, 18])
    expect(first.plusTireSizes).toEqual(["225/40R18", "225/45R17"])
    expect(second.plusDiameters).toEqual([17, 18])
    const rows = await prisma.fitmentCache.findMany({ where: { key: { startsWith: "list:" } } })
    expect(rows.every((row) => !row.payload.includes("225/45R17") && !row.payload.includes("bolt_pattern"))).toBe(true)
  })

  it("does not call Wheel-Size for a motorcycle", async () => {
    process.env.WHEEL_SIZE_API_KEY = "test-key"
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)
    const spec = await lookupFitment({ year: 2018, make: "Honda", model: "Civic", class: "motorcycle" })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(spec.source).toBe("estimated")
    expect(spec.note.toLowerCase()).toContain("motorcycles")
    expect(parseList({ data: [{ slug: "honda", name: "Honda" }] })).toEqual([{ slug: "honda", name: "Honda" }])
  })
})

describe("compatibility and VIN", () => {
  it("flags body kits, lights, seat covers, subs, and lift kits without inventing a fit", () => {
    const lift = getProduct("fox-2-lift")!
    expect(compatibilityFlag(lift, { year: 2018, make: "Honda", model: "Civic", body: "sedan" })).toContain("truck")
    expect(compatibilityFlag(lift, { year: 2020, make: "Toyota", model: "Tacoma", body: "truck" })).toContain("this body style")
    expect(productMatchesVehicle(getProduct("apr-fk8-lip")!, { year: 2018, make: "Honda", model: "Civic" })).toBe(false)
    expect(compatibilityFlag(getProduct("apr-fk8-lip")!, { year: 2018, make: "Honda", model: "Civic Type R" })).toContain("names this vehicle")
    expect(compatibilityFlag(getProduct("coverking-black")!, { year: 2018, make: "Honda", model: "Civic", body: "sedan" })).toContain("does not name")
    expect(compatibilityFlag(getProduct("audio-skar-sk1x12v")!, { make: "Honda", model: "Civic" })).toContain("estimate")
    expect(productMatchesVehicle(getProduct("audio-jl-tacoma-stealth")!, { year: 2018, make: "Honda", model: "Civic" })).toBe(false)
    expect(compatibilityFlag(getProduct("alpharex-ram-nova")!, { year: 2021, make: "Ram", model: "1500", body: "truck" })).toContain("names this vehicle")
    expect(compatibilityFlag(getProduct("enkei-rpf1")!, { make: "Honda", model: "Civic" })).toBeNull()
  })

  it("fills year, make, model, and trim from a VIN decode payload", () => {
    expect(normalizeVin("1hgcm82633a004352")).toBe("1HGCM82633A004352")
    expect(normalizeVin("1HGCM82633A00435")).toBeNull()
    expect(normalizeVin("1HGCM82633A00435O")).toBeNull()
    const decoded = parseVinValues({
      Results: [{ ModelYear: "2018", Make: "HONDA", Model: "Civic", Trim: "LX", BodyClass: "Sedan/Saloon" }],
    })
    expect("vehicle" in decoded && decoded.vehicle).toMatchObject({ year: 2018, make: "Honda", model: "Civic", trim: "LX", body: "sedan" })
    expect("error" in parseVinValues({ Results: [{ ModelYear: "", Make: "", Model: "" }] })).toBe(true)
    const picked = pickerReducer(
      { year: "", make: "", model: "", trim: "", trimsLoading: false },
      { type: "decoded", year: "2018", make: "Honda", model: "Civic", trim: "LX" },
    )
    expect(picked).toMatchObject({ year: "2018", make: "Honda", model: "Civic", trim: "LX" })
  })
})
