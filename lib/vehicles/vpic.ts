const BASE = "https://vpic.nhtsa.dot.gov/api/vehicles"

export type VpicMake = { id: number; name: string }
export type VpicModel = { name: string; vehicleType: "passenger car" | "truck" | "mpv" | "motorcycle" }
export type VehicleListClass = "car" | "motorcycle"
export type VpicTrim = { name: string; body: string | null }

const TYPES = [
  ["passenger car", "passenger car"],
  ["truck", "truck"],
  ["multipurpose passenger vehicle", "mpv"],
] as const

type CacheEntry<T> = { at: number; value: T }
const cache = new Map<string, CacheEntry<unknown>>()
const TTL = 24 * 60 * 60 * 1000

async function getJson<T>(path: string): Promise<T> {
  const hit = cache.get(path)
  if (hit && Date.now() - hit.at < TTL) return hit.value as T
  const response = await fetch(`${BASE}${path}${path.includes("?") ? "&" : "?"}format=json`, {
    headers: { accept: "application/json" },
  })
  if (!response.ok) throw new Error(`NHTSA vPIC returned ${response.status}`)
  const body = (await response.json()) as T
  cache.set(path, { at: Date.now(), value: body })
  return body
}

export function parseMakes(payload: { Results?: { MakeId?: number; MakeName?: string }[] }): VpicMake[] {
  const rows = new Map<number, string>()
  for (const row of payload.Results ?? []) {
    if (!row.MakeId || !row.MakeName) continue
    const name = titleCase(row.MakeName)
    if (!rows.has(row.MakeId)) rows.set(row.MakeId, name)
  }
  return [...rows.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export function parseModels(
  payload: { Results?: { Model_Name?: string }[] },
  vehicleType: VpicModel["vehicleType"],
): VpicModel[] {
  const names = new Set<string>()
  for (const row of payload.Results ?? []) {
    const name = row.Model_Name?.trim()
    if (name) names.add(name)
  }
  return [...names].sort((a, b) => a.localeCompare(b)).map((name) => ({ name, vehicleType }))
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
    trims.push({ name: model, body: bodyFromSpec(model) })
  }
  return trims
}

export function bodyFromSpec(model: string): string | null {
  const text = model.toUpperCase()
  if (text.includes("PICKUP") || text.includes("CREW CAB") || text.includes("REG CAB")) return "truck"
  if (text.includes("COUPE")) return "coupe"
  if (text.includes("SEDAN")) return "sedan"
  if (text.includes("HATCH")) return "hatch"
  if (text.includes("WAGON")) return "wagon"
  if (text.includes("VAN")) return "van"
  if (text.includes("SUV") || text.includes("UTILITY")) return "suv"
  return null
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

export async function listTrims(year: number, make: string, model: string): Promise<VpicTrim[]> {
  const payload = await getJson<{ Results?: { Specs?: { Name?: string; Value?: string }[] }[] }>(
    `/GetCanadianVehicleSpecifications/?year=${year}&make=${encodeURIComponent(make)}&model=${encodeURIComponent(model)}&units=US`,
  )
  return parseTrims(payload)
}

function titleCase(value: string) {
  return value
    .toLowerCase()
    .split(/\s+/)
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : part))
    .join(" ")
}
