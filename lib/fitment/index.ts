import localRows from "@/data/fitment-local.json"
import { prisma } from "@/lib/db"
import type { FitmentSpec, VehicleFitmentInput } from "@/lib/fitment/types"

type LocalRow = {
  make: string
  model: string
  yearMin: number
  yearMax: number
  boltPattern: string
  centerBore: number
  diameters: number[]
}

type WheelFace = {
  tire?: string | null
  tire_full?: string | null
  rim_diameter?: number | null
  rim_offset?: number | null
}

type WheelRow = {
  trim?: string | null
  name?: string | null
  technical?: { bolt_pattern?: string | null; centre_bore?: string | number | null } | null
  wheels?: { is_stock?: boolean | null; front?: WheelFace | null; rear?: WheelFace | null }[] | null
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

type ListItem = { slug: string; name: string }

/** One make, or one model's years and trims. Never walks the whole catalog. */
async function resolveWheelSizeSlugs(input: VehicleFitmentInput, key: string) {
  const makeSlug = await officialSlug(`list:makes`, "/makes/", input.make || "", key, slug(input.make || ""))
  const modelSlug = await officialSlug(
    `list:models:${makeSlug}`,
    `/models/?make=${encodeURIComponent(makeSlug)}`,
    input.model || "",
    key,
    slug(input.model || ""),
  )
  if (input.year) {
    await officialSlug(
      `list:years:${makeSlug}:${modelSlug}`,
      `/years/?make=${encodeURIComponent(makeSlug)}&model=${encodeURIComponent(modelSlug)}`,
      String(input.year),
      key,
      String(input.year),
    )
  }
  if (input.year && input.trim) {
    await officialSlug(
      `list:trims:${makeSlug}:${modelSlug}:${input.year}`,
      `/modifications/?make=${encodeURIComponent(makeSlug)}&model=${encodeURIComponent(modelSlug)}&year=${encodeURIComponent(String(input.year))}`,
      input.trim,
      key,
      slug(input.trim),
    )
  }
  return { make: makeSlug, model: modelSlug }
}

async function officialSlug(cacheKey: string, path: string, label: string, apiKey: string, fallback: string) {
  try {
    const items = await wheelSizeList(cacheKey, path, apiKey)
    return matchSlug(items, label) || fallback
  } catch {
    return fallback
  }
}

export function parseWheelSizePayload(body: unknown, input: VehicleFitmentInput): FitmentSpec | null {
  const rows = Array.isArray((body as { data?: unknown })?.data) ? ((body as { data: WheelRow[] }).data) : []
  if (!rows.length) return null
  const wanted = input.trim?.trim()
  const matched = wanted ? rows.filter((row) => trimMatches(row, wanted)) : rows
  const used = matched.length ? matched : rows
  const technical = used.find((row) => row.technical?.bolt_pattern && row.technical.bolt_pattern !== "N/A")?.technical
  if (!technical?.bolt_pattern) return null
  const diameters = new Set<number>()
  const plusDiameters = new Set<number>()
  const offsets: number[] = []
  const tireSizes = new Set<string>()
  const plusTireSizes = new Set<string>()
  for (const row of used) {
    for (const wheel of row.wheels ?? []) {
      const faces = [wheel.front, wheel.rear]
      const stock = wheel.is_stock !== false
      for (const face of faces) {
        if (!face) continue
        if (typeof face.rim_diameter === "number") {
          if (stock) diameters.add(face.rim_diameter)
          else plusDiameters.add(face.rim_diameter)
        }
        if (stock && typeof face.rim_offset === "number") offsets.push(face.rim_offset)
        const tire = tireToken(face.tire) || tireToken(face.tire_full)
        if (!tire) continue
        if (stock) tireSizes.add(tire)
        else plusTireSizes.add(tire)
      }
    }
  }
  for (const diameter of diameters) plusDiameters.delete(diameter)
  for (const tire of tireSizes) plusTireSizes.delete(tire)
  const bore = Number(technical.centre_bore)
  const trimNote = wanted && !matched.length ? " The trim was not in that lookup, so this is the model-wide range." : ""
  return {
    source: "wheel-size",
    boltPattern: technical.bolt_pattern,
    centerBore: Number.isFinite(bore) ? bore : null,
    diameters: [...diameters].sort((a, b) => a - b),
    plusDiameters: [...plusDiameters].sort((a, b) => a - b),
    offsetMin: offsets.length ? Math.min(...offsets) : null,
    offsetMax: offsets.length ? Math.max(...offsets) : null,
    tireSizes: [...tireSizes].sort(),
    plusTireSizes: [...plusTireSizes].sort(),
    trim: wanted && matched.length ? wanted : null,
    note: `Live fitment for this vehicle. OEM and plus sizes come from that lookup. A shop still confirms offset, bore, and the exact wheel.${trimNote}`,
  }
}

function tireToken(value: unknown) {
  if (typeof value !== "string") return null
  const match = value.toUpperCase().match(/\d{3}\/\d{2}Z?R\d{2}/)
  return match ? match[0].replace("ZR", "R") : null
}

function trimMatches(row: WheelRow, trim: string) {
  const want = slug(trim)
  if (!want) return true
  const have = slug(String(row.trim || row.name || ""))
  if (!have) return false
  return have.includes(want) || want.includes(have)
}

async function lookupWheelSize(
  input: VehicleFitmentInput,
  key: string,
  slugs: { make: string; model: string },
): Promise<FitmentSpec | null> {
  const params = new URLSearchParams({
    make: slugs.make,
    model: slugs.model,
    user_key: key,
    region: "usdm",
  })
  if (input.year) params.set("year", String(input.year))
  const response = await fetch(`https://api.wheel-size.com/v2/search/by_model/?${params}`, {
    headers: { accept: "application/json" },
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return parseWheelSizePayload(await response.json(), input)
}

async function wheelSizeList(cacheKey: string, path: string, apiKey: string): Promise<ListItem[]> {
  const cached = await readList(cacheKey)
  if (cached) return cached
  const join = path.includes("?") ? "&" : "?"
  const response = await fetch(`https://api.wheel-size.com/v2${path}${join}user_key=${encodeURIComponent(apiKey)}`, {
    headers: { accept: "application/json" },
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const items = parseList(await response.json())
  if (items.length) await writeList(cacheKey, items)
  return items
}

export function parseList(body: unknown): ListItem[] {
  const data = (body as { data?: unknown })?.data
  if (!Array.isArray(data)) return []
  const items: ListItem[] = []
  for (const row of data) {
    if (typeof row === "string" || typeof row === "number") {
      items.push({ slug: String(row), name: String(row) })
      continue
    }
    if (!row || typeof row !== "object") continue
    const record = row as { slug?: string | number; name?: string; name_en?: string; trim?: string }
    const name = String(record.name_en || record.name || record.trim || record.slug || "").trim()
    if (!name) continue
    items.push({ slug: String(record.slug ?? name), name })
  }
  return items
}

function matchSlug(items: ListItem[], label: string) {
  const want = slug(label)
  const hit = items.find((item) => slug(item.name) === want || slug(item.slug) === want)
  return hit?.slug ?? null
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
    tireSizes: [],
    plusTireSizes: [],
    trim: null,
    note,
  }
}

function slug(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
}
