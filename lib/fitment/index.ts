import localRows from "@/data/fitment-local.json"
import { prisma } from "@/lib/db"
import type { FitmentSpec, VehicleFitmentInput } from "@/lib/fitment/types"
import {
  byModelUrl,
  matchSlug,
  mergeUpsteps,
  originalEquipment,
  parseList,
  parseWheelSizePayload,
  upstepsUrl,
  wheelSizeUrl,
  WHEEL_SIZE_PATHS,
  WHEEL_SIZE_REGION,
  type ListItem,
} from "@/lib/fitment/wheel-size"

export { parseList, parseWheelSizePayload } from "@/lib/fitment/wheel-size"

type LocalRow = {
  make: string
  model: string
  yearMin: number
  yearMax: number
  boltPattern: string
  centerBore: number
  diameters: number[]
}

const ROWS = (localRows as { rows: LocalRow[] }).rows

/**
 * Wheel-Size allows a server cache of make, model, year, and trim lists.
 * The fitment search itself is not cached and is not prefetched in bulk.
 */
export const WHEEL_SIZE_LIST_CACHE_MS = 24 * 60 * 60 * 1000

const ESTIMATED_NOTE = "Estimated from a curated OEM list. Live fitment is not available right now."
const FALLBACK_NOTE = "Live fitment is not available right now. Showing the curated OEM estimate for this model."
const EMPTY_NOTE = "No fitment record for this vehicle. Live fitment is not available right now."
const MOTO_NOTE = "Live wheel fitment does not cover motorcycles. This is the curated estimate."
const MOTO_EMPTY = "Live wheel fitment does not cover motorcycles."

export function lookupLocalFitment(input: VehicleFitmentInput): FitmentSpec | null {
  const make = input.make?.trim().toLowerCase()
  const model = input.model?.trim().toLowerCase()
  if (!make || !model) return null
  const year = input.year ?? null
  const row = ROWS.find((item) => {
    const makeOk = make.includes(item.make.toLowerCase()) || item.make.toLowerCase().includes(make)
    const modelOk = model.includes(item.model.toLowerCase()) || item.model.toLowerCase().includes(model)
    if (!makeOk || !modelOk) return false
    if (year && (year < item.yearMin || year > item.yearMax)) return false
    return true
  })
  if (!row) return null
  return {
    source: "estimated",
    boltPattern: row.boltPattern,
    centerBore: row.centerBore,
    diameters: row.diameters,
    plusDiameters: [],
    offsetMin: null,
    offsetMax: null,
    widthMin: null,
    widthMax: null,
    tireSizes: [],
    plusTireSizes: [],
    trim: input.trim?.trim() || null,
    note: ESTIMATED_NOTE,
  }
}

export async function lookupFitment(input: VehicleFitmentInput): Promise<FitmentSpec> {
  if (input.class === "motorcycle") {
    const local = lookupLocalFitment(input)
    return local ? { ...local, note: MOTO_NOTE } : empty(MOTO_EMPTY)
  }
  const key = process.env.WHEEL_SIZE_API_KEY?.trim()
  if (!key || !input.make || !input.model) {
    return lookupLocalFitment(input) ?? empty(EMPTY_NOTE)
  }
  try {
    const slugs = await resolveWheelSizeSlugs(input, key)
    const live = await lookupWheelSize(input, key, slugs)
    if (live) return live
  } catch {
    const fallback = lookupLocalFitment(input)
    if (fallback) return { ...fallback, note: FALLBACK_NOTE }
    return empty(EMPTY_NOTE)
  }
  const fallback = lookupLocalFitment(input)
  if (fallback) return { ...fallback, note: FALLBACK_NOTE }
  return empty(EMPTY_NOTE)
}

/** One make, or one model's years and trims. Never walks the whole catalog. */
async function resolveWheelSizeSlugs(input: VehicleFitmentInput, key: string) {
  const makeSlug =
    (await matchedSlug(`list:makes`, WHEEL_SIZE_PATHS.makes, { region: WHEEL_SIZE_REGION }, input.make || "", key)) ||
    slug(input.make || "")
  const modelSlug =
    (await matchedSlug(
      `list:models:${makeSlug}`,
      WHEEL_SIZE_PATHS.models,
      { make: makeSlug, region: WHEEL_SIZE_REGION },
      input.model || "",
      key,
    )) || slug(input.model || "")
  if (input.year) {
    await matchedSlug(
      `list:years:${makeSlug}:${modelSlug}`,
      WHEEL_SIZE_PATHS.years,
      { make: makeSlug, model: modelSlug, region: WHEEL_SIZE_REGION },
      String(input.year),
      key,
    )
  }
  let modification: string | null = null
  if (input.year && input.trim) {
    modification = await matchedSlug(
      `list:trims:${makeSlug}:${modelSlug}:${input.year}`,
      WHEEL_SIZE_PATHS.modifications,
      { make: makeSlug, model: modelSlug, year: input.year, region: WHEEL_SIZE_REGION },
      input.trim,
      key,
    )
  }
  return { make: makeSlug, model: modelSlug, modification }
}

async function matchedSlug(
  cacheKey: string,
  path: string,
  query: Record<string, string | number>,
  label: string,
  apiKey: string,
) {
  try {
    const items = await wheelSizeList(cacheKey, wheelSizeUrl(path, query, apiKey))
    return matchSlug(items, label)
  } catch {
    return null
  }
}

async function lookupWheelSize(
  input: VehicleFitmentInput,
  key: string,
  slugs: { make: string; model: string; modification: string | null },
): Promise<FitmentSpec | null> {
  const response = await fetch(
    byModelUrl({ make: slugs.make, model: slugs.model, year: input.year, modification: slugs.modification }, key),
    { headers: { accept: "application/json" } },
  )
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const body = await response.json()
  const spec = parseWheelSizePayload(body, input)
  if (!spec) return null
  const plus: unknown[] = []
  for (const equipment of originalEquipment(body, input)) {
    try {
      const upstep = await fetch(upstepsUrl(equipment, key), { headers: { accept: "application/json" } })
      if (!upstep.ok) continue
      plus.push(await upstep.json())
    } catch {
      // Plus sizes from the search payload still stand when upsteps fails.
    }
  }
  return plus.length ? mergeUpsteps(spec, plus) : spec
}

async function wheelSizeList(cacheKey: string, url: string): Promise<ListItem[]> {
  const cached = await readList(cacheKey)
  if (cached) return cached
  const response = await fetch(url, { headers: { accept: "application/json" } })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const items = parseList(await response.json())
  if (items.length) await writeList(cacheKey, items)
  return items
}

async function readList(key: string): Promise<ListItem[] | null> {
  try {
    const row = await prisma.fitmentCache.findUnique({ where: { key } })
    if (!row || row.expiresAt.getTime() <= Date.now()) return null
    const payload = JSON.parse(row.payload) as { kind?: string; items?: ListItem[] }
    if (payload.kind !== "list" || !Array.isArray(payload.items)) return null
    return payload.items
  } catch {
    return null
  }
}

async function writeList(key: string, items: ListItem[]) {
  const expiresAt = new Date(Date.now() + WHEEL_SIZE_LIST_CACHE_MS)
  const payload = JSON.stringify({ kind: "list", items })
  try {
    await prisma.fitmentCache.upsert({
      where: { key },
      create: { key, payload, expiresAt },
      update: { payload, fetchedAt: new Date(), expiresAt },
    })
  } catch {
    // The next user action can fetch the list again.
  }
}

function empty(note: string): FitmentSpec {
  return {
    source: "none",
    boltPattern: null,
    centerBore: null,
    diameters: [],
    plusDiameters: [],
    offsetMin: null,
    offsetMax: null,
    widthMin: null,
    widthMax: null,
    tireSizes: [],
    plusTireSizes: [],
    trim: null,
    note,
  }
}

function slug(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
}
