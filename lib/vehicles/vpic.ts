import { brandYearSpan, catalogFromYearPages, type BrandModel } from "@/lib/vehicles/brand-catalog"

const BASE = "https://vpic.nhtsa.dot.gov/api/vehicles"
export const VPIC_TIMEOUT_MS = 8_000

export type VpicMake = { id: number; name: string }
export type VpicModel = { name: string; vehicleType: "passenger car" | "truck" | "mpv" | "motorcycle" }
export type VehicleListClass = "car" | "motorcycle"
export type VpicTrim = { name: string; body: string | null }

const TYPES = [
  ["passenger car", "passenger car"],
  ["truck", "truck"],
  ["multipurpose passenger vehicle", "mpv"],
] as const

/** NHTSA sends these in capitals. Title case turns them into Bmw, Gmc, Mclaren, Mercedes-benz. */
const MAKE_CASE: Record<string, string> = {
  BMW: "BMW",
  GMC: "GMC",
  MINI: "MINI",
  FIAT: "FIAT",
  MG: "MG",
  DS: "DS",
  BYD: "BYD",
  KTM: "KTM",
  INFINITI: "INFINITI",
  "AM GENERAL": "AM General",
  "MV AGUSTA": "MV Agusta",
  MCLAREN: "McLaren",
  "MERCEDES-BENZ": "Mercedes-Benz",
  "ROLLS-ROYCE": "Rolls-Royce",
  "CAN-AM": "Can-Am",
  "HARLEY-DAVIDSON": "Harley-Davidson",
  "ALFA ROMEO": "Alfa Romeo",
  "ASTON MARTIN": "Aston Martin",
  "LAND ROVER": "Land Rover",
  RAM: "Ram",
}

export const POPULAR_MAKES = [
  "Ford",
  "Chevrolet",
  "Toyota",
  "Honda",
  "Nissan",
  "Jeep",
  "Ram",
  "GMC",
  "Hyundai",
  "Kia",
  "Subaru",
  "Volkswagen",
  "BMW",
  "Mercedes-Benz",
  "Audi",
  "Lexus",
  "Mazda",
  "Dodge",
  "Tesla",
  "Porsche",
] as const

type CacheEntry<T> = { at: number; value: T }
const cache = new Map<string, CacheEntry<unknown>>()
const inflight = new Map<string, Promise<unknown>>()
const TTL = 24 * 60 * 60 * 1000

export function clearVpicCache() {
  cache.clear()
  inflight.clear()
}

function vpicTimeout() {
  const raw = Number(process.env.VPIC_TIMEOUT_MS)
  if (Number.isFinite(raw) && raw >= 20 && raw <= 20_000) return raw
  return VPIC_TIMEOUT_MS
}

async function getJson<T>(path: string): Promise<T> {
  const hit = cache.get(path)
  if (hit && Date.now() - hit.at < TTL) return hit.value as T
  const pending = inflight.get(path)
  if (pending) return pending as Promise<T>
  const work = loadJson<T>(path).finally(() => {
    inflight.delete(path)
  })
  inflight.set(path, work)
  return work
}

async function loadJson<T>(path: string): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${BASE}${path}${path.includes("?") ? "&" : "?"}format=json`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(vpicTimeout()),
    })
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new Error("NHTSA vPIC timed out.")
    }
    throw new Error("NHTSA vPIC is unavailable.")
  }
  if (!response.ok) throw new Error(`NHTSA vPIC returned ${response.status}`)
  const body = (await response.json()) as T
  cache.set(path, { at: Date.now(), value: body })
  return body
}

export function displayMake(raw: string) {
  const key = raw.trim().toUpperCase().replace(/\s+/g, " ")
  if (MAKE_CASE[key]) return MAKE_CASE[key]
  return key
    .split(/(\s+|-)/)
    .map((part) => {
      if (!part || part === "-" || /^\s+$/.test(part)) return part
      if (MAKE_CASE[part]) return MAKE_CASE[part]
      return part[0] + part.slice(1).toLowerCase()
    })
    .join("")
}

/** Year-led custom entries such as "1955 Custom Belair" are not manufacturers. */
export function isJunkMake(name: string) {
  const text = name.trim()
  if (!/[a-z]/i.test(text)) return true
  if (/^(19|20)\d{2}\b/.test(text)) return true
  if (/\b(19|20)\d{2}\b/.test(text) && /\bcustom\b/i.test(text)) return true
  if (/\bcustom bel\s?air\b/i.test(text)) return true
  return false
}

/** Quoted year fragments such as Ford's "'34" are not models. */
export function isJunkModel(name: string) {
  const text = name.trim()
  if (text.length < 2) return true
  if (/['"‘’“”]/.test(text)) return true
  if (!/[a-z]/i.test(text)) {
    return !/^(86|911|500|124|356|718|1500|2500|3500)$/.test(text)
  }
  return false
}

export function parseMakes(payload: { Results?: { MakeId?: number; MakeName?: string }[] }): VpicMake[] {
  const rows = new Map<number, string>()
  for (const row of payload.Results ?? []) {
    if (!row.MakeId || !row.MakeName) continue
    const name = displayMake(row.MakeName)
    if (isJunkMake(name)) continue
    if (!rows.has(row.MakeId)) rows.set(row.MakeId, name)
  }
  return [...rows.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export function groupMakes(makes: VpicMake[]) {
  const byName = new Map(makes.map((make) => [make.name.toLowerCase(), make]))
  const popular = POPULAR_MAKES.map((name) => byName.get(name.toLowerCase())).filter((item): item is VpicMake => Boolean(item))
  const popularIds = new Set(popular.map((item) => item.id))
  return { popular, makes: makes.filter((item) => !popularIds.has(item.id)) }
}

export function parseModels(
  payload: { Results?: { Model_Name?: string }[] },
  vehicleType: VpicModel["vehicleType"],
): VpicModel[] {
  const names = new Set<string>()
  for (const row of payload.Results ?? []) {
    const name = row.Model_Name?.trim()
    if (name && !isJunkModel(name)) names.add(name)
  }
  return [...names].sort((a, b) => a.localeCompare(b)).map((name) => ({ name, vehicleType }))
}

const TRIM_KEEP: Record<string, string> = {
  "4WD": "4WD",
  "2WD": "2WD",
  AWD: "AWD",
  FWD: "FWD",
  RWD: "RWD",
  "4X4": "4x4",
  "4X2": "4x2",
  "2DR": "2-door",
  "4DR": "4-door",
  SXT: "SXT",
  TRX: "TRX",
  SRT: "SRT",
  HEMI: "HEMI",
  GT: "GT",
  GTI: "GTI",
  ST: "ST",
  RS: "RS",
  SS: "SS",
  LE: "LE",
  XLE: "XLE",
  SE: "SE",
  SV: "SV",
  SL: "SL",
  SLT: "SLT",
  SR: "SR",
  LT: "LT",
  LTZ: "LTZ",
  LX: "LX",
  EX: "EX",
  DX: "DX",
  SI: "Si",
  RT: "R/T",
  "R/T": "R/T",
  HO: "HO",
  XL: "XL",
  XLT: "XLT",
  LARIAT: "Lariat",
  LARAMIE: "Laramie",
}

/** Canadian spec rows arrive in capitals. Keep drivetrain tokens and sentence-case the rest. */
export function displayTrim(name: string) {
  const letters = name.replace(/[^A-Za-z]/g, "")
  if (!letters) return name
  const caps = letters.replace(/[^A-Z]/g, "").length
  if (caps / letters.length < 0.8) return name
  return name
    .split(/([^A-Za-z0-9/]+)/)
    .map((part) => {
      if (!part || /[^A-Za-z0-9/]/.test(part)) return part
      const key = part.toUpperCase()
      if (TRIM_KEEP[key]) return TRIM_KEEP[key]
      return part[0] + part.slice(1).toLowerCase()
    })
    .join("")
}

export function parseTrims(payload: {
  Results?: { Specs?: { Name?: string; Value?: string }[] }[]
}): VpicTrim[] {
  const trims: VpicTrim[] = []
  const seen = new Set<string>()
  for (const row of payload.Results ?? []) {
    const model = row.Specs?.find((spec) => spec.Name === "Model")?.Value?.trim()
    if (!model || seen.has(model)) continue
    seen.add(model)
    trims.push({ name: displayTrim(model), body: bodyFromSpec(model) })
  }
  return trims
}

function hasToken(text: string, phrase: string) {
  const pattern = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")
  return new RegExp(`(?:^|[^A-Z0-9])${pattern}(?:[^A-Z0-9]|$)`).test(text)
}

export function bodyFromSpec(model: string): string | null {
  const text = model.toUpperCase()
  if (hasToken(text, "CONVERTIBLE") || hasToken(text, "ROADSTER") || hasToken(text, "SPYDER") || hasToken(text, "SPIDER")) {
    return "convertible"
  }
  if (
    hasToken(text, "PICKUP") ||
    hasToken(text, "CREW CAB") ||
    hasToken(text, "REG CAB") ||
    hasToken(text, "REGULAR CAB") ||
    hasToken(text, "QUAD CAB") ||
    hasToken(text, "DOUBLE CAB") ||
    hasToken(text, "ACCESS CAB") ||
    hasToken(text, "EXT CAB") ||
    hasToken(text, "EXTENDED CAB") ||
    hasToken(text, "KING CAB") ||
    hasToken(text, "MEGA CAB") ||
    hasToken(text, "SUPER CAB") ||
    hasToken(text, "SUPERCREW")
  ) {
    return "truck"
  }
  if (hasToken(text, "COUPE")) return "coupe"
  if (hasToken(text, "SEDAN")) return "sedan"
  if (hasToken(text, "HATCH")) return "hatch"
  if (hasToken(text, "WAGON")) return "wagon"
  if (hasToken(text, "VAN")) return "van"
  if (hasToken(text, "SUV") || hasToken(text, "UTILITY")) return "suv"
  return null
}

const PICKUP_MODEL = /\b(1500|2500|3500|f-150|f-250|f-350|silverado|sierra|tacoma|tundra|ranger|colorado|canyon|gladiator|ridgeline|frontier|titan)\b/i

export function isVanBodyTrim(trim: { name: string; body: string | null }) {
  if (trim.body === "van") return true
  return /\b(promaster|pro master|sprinter|transit|cargo van)\b/i.test(trim.name)
}

/** A Ram 1500 spec pull also returns ProMaster cargo vans. Those are not pickup trims. */
export function filterTrimsForModel(model: string, trims: VpicTrim[]) {
  if (!PICKUP_MODEL.test(model)) return trims
  return trims.filter((trim) => !isVanBodyTrim(trim))
}

/** Brands for the car/truck picker. Uses GetMakesForVehicleType/car and /truck. */
export async function listBrandMakes(): Promise<VpicMake[]> {
  const settled = await Promise.allSettled([
    getJson<{ Results?: { MakeId?: number; MakeName?: string }[] }>("/GetMakesForVehicleType/car"),
    getJson<{ Results?: { MakeId?: number; MakeName?: string }[] }>("/GetMakesForVehicleType/truck"),
  ])
  const merged = new Map<number, string>()
  for (const result of settled) {
    if (result.status !== "fulfilled") continue
    for (const make of parseMakes(result.value)) merged.set(make.id, make.name)
  }
  if (!merged.size) throw new Error("NHTSA vPIC is unavailable.")
  return [...merged.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** Models and the years each one was offered. Each year is one GetModelsForMakeYear call. */
export async function listBrandCatalog(make: string, years = brandYearSpan()): Promise<BrandModel[]> {
  const pages: { year: number; names: string[] }[] = []
  let cursor = 0
  const workers = Array.from({ length: Math.min(6, Math.max(years.length, 1)) }, async () => {
    while (cursor < years.length) {
      const year = years[cursor]
      cursor += 1
      if (year == null) return
      try {
        const payload = await getJson<{ Results?: { Model_Name?: string }[] }>(
          `/GetModelsForMakeYear/make/${encodeURIComponent(make)}/modelyear/${year}`,
        )
        pages.push({ year, names: (payload.Results ?? []).map((row) => row.Model_Name || "").filter(Boolean) })
      } catch {
        // Skip a year that vPIC did not answer. An empty catalog still fails closed.
      }
    }
  })
  await Promise.all(workers)
  const catalog = catalogFromYearPages(pages)
  if (!catalog.length) throw new Error("NHTSA vPIC is unavailable.")
  return catalog
}

export async function listMakes(vehicleClass: VehicleListClass = "car"): Promise<VpicMake[]> {
  const types = vehicleClass === "motorcycle" ? ([["motorcycle", "motorcycle"]] as const) : TYPES
  const pages = await Promise.all(
    types.map(([type]) =>
      getJson<{ Results?: { MakeId?: number; MakeName?: string }[] }>(
        `/GetMakesForVehicleType/${encodeURIComponent(type)}`,
      ),
    ),
  )
  const merged = new Map<number, string>()
  for (const page of pages) {
    for (const make of parseMakes(page)) merged.set(make.id, make.name)
  }
  return [...merged.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export async function listModels(year: number, make: string, vehicleClass: VehicleListClass = "car"): Promise<VpicModel[]> {
  const types = vehicleClass === "motorcycle" ? ([["motorcycle", "motorcycle"]] as const) : TYPES
  const pages = await Promise.all(
    types.map(async ([type, label]) => {
      const payload = await getJson<{ Results?: { Model_Name?: string }[] }>(
        `/GetModelsForMakeYear/make/${encodeURIComponent(make)}/modelyear/${year}/vehicletype/${encodeURIComponent(type)}`,
      )
      return parseModels(payload, label)
    }),
  )
  const byName = new Map<string, VpicModel>()
  for (const page of pages) {
    for (const model of page) {
      if (!byName.has(model.name)) byName.set(model.name, model)
    }
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name))
}

export type VinVehicle = {
  year: number
  make: string
  model: string
  trim: string | null
  body: string | null
}

/** 17 characters, with I, O, and Q excluded the way a VIN is printed. */
export function normalizeVin(value: string) {
  const vin = value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "")
  if (vin.length !== 17 || /[IOQ]/.test(vin)) return null
  return vin
}

export function parseVinValues(payload: { Results?: Record<string, string>[] }): { vehicle: VinVehicle } | { error: string } {
  const row = payload.Results?.[0]
  if (!row) return { error: "That VIN did not return a vehicle. Check the 17 characters and try again." }
  const year = Number(row.ModelYear)
  const make = row.Make ? displayMake(row.Make) : ""
  const model = row.Model?.trim() || ""
  if (!Number.isInteger(year) || year < 1981 || year > 2100 || !make || !model) {
    return { error: "That VIN did not return a year, make, and model. Check the 17 characters and try again." }
  }
  const trimRaw = row.Trim?.trim() || row.Series?.trim() || ""
  return {
    vehicle: {
      year,
      make,
      model,
      trim: trimRaw ? displayTrim(trimRaw) : null,
      body: bodyFromVinClass(row.BodyClass),
    },
  }
}

export function bodyFromVinClass(bodyClass?: string | null): string | null {
  const text = (bodyClass || "").toLowerCase()
  if (!text) return null
  if (text.includes("motorcycle")) return "motorcycle"
  if (text.includes("convertible") || text.includes("roadster")) return "convertible"
  if (text.includes("pickup") || text.includes("truck")) return "truck"
  if (text.includes("coupe")) return "coupe"
  if (text.includes("sedan")) return "sedan"
  if (text.includes("hatch")) return "hatch"
  if (text.includes("wagon")) return "wagon"
  if (text.includes("van") || text.includes("minivan")) return "van"
  if (text.includes("suv") || text.includes("sport utility") || text.includes("multipurpose") || text.includes("crossover")) return "suv"
  return null
}

export async function decodeVin(vin: string): Promise<{ vehicle: VinVehicle } | { error: string }> {
  let response: Response
  try {
    response = await fetch(`${BASE}/DecodeVinValues/${encodeURIComponent(vin)}?format=json`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(vpicTimeout()),
    })
  } catch {
    return { error: "The VIN lookup is not available right now. You can still pick the year, make, and model." }
  }
  if (!response.ok) return { error: "The VIN lookup is not available right now. You can still pick the year, make, and model." }
  return parseVinValues((await response.json()) as { Results?: Record<string, string>[] })
}

export async function listTrims(year: number, make: string, model: string): Promise<VpicTrim[]> {
  const payload = await getJson<{ Results?: { Specs?: { Name?: string; Value?: string }[] }[] }>(
    `/GetCanadianVehicleSpecifications/?year=${year}&make=${encodeURIComponent(make)}&model=${encodeURIComponent(model)}&units=US`,
  )
  return filterTrimsForModel(model, parseTrims(payload))
}
