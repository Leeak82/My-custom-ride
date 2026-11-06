import type { FitmentSpec, VehicleFitmentInput } from "@/lib/fitment/types"

/** Wheel Fitment API v2. Search and upsteps are live. Lists are cached separately. */
export const WHEEL_SIZE_API = "https://api.wheel-size.com"
export const WHEEL_SIZE_REGION = "usdm"

export const WHEEL_SIZE_PATHS = {
  makes: "/v2/makes/",
  models: "/v2/models/",
  years: "/v2/years/",
  modifications: "/v2/modifications/",
  byModel: "/v2/search/by_model/",
  upsteps: "/v2/upsteps/",
  schema: "/v2/schema/",
} as const

/**
 * Response fields this client reads. `npm run wheel-size:schema` checks them
 * against /v2/schema/ when WHEEL_SIZE_API_KEY is set.
 * `data.wheels.front` means each wheel object's front face.
 */
export const WHEEL_SIZE_RESPONSE_FIELDS: Record<string, string[]> = {
  [WHEEL_SIZE_PATHS.makes]: ["data.slug", "data.name", "data.name_en"],
  [WHEEL_SIZE_PATHS.models]: ["data.slug", "data.name", "data.name_en"],
  [WHEEL_SIZE_PATHS.years]: ["data.slug", "data.name"],
  [WHEEL_SIZE_PATHS.modifications]: ["data.slug", "data.name", "data.trim"],
  [WHEEL_SIZE_PATHS.byModel]: [
    "data.trim",
    "data.name",
    "data.technical.bolt_pattern",
    "data.technical.centre_bore",
    "data.wheels.is_stock",
    "data.wheels.front.rim_diameter",
    "data.wheels.front.rim_width",
    "data.wheels.front.rim_offset",
    "data.wheels.front.tire",
    "data.wheels.front.tire_full",
    "data.wheels.front.tire_width",
    "data.wheels.front.tire_aspect_ratio",
    "data.wheels.rear.rim_diameter",
    "data.wheels.rear.rim_width",
    "data.wheels.rear.rim_offset",
    "data.wheels.rear.tire",
    "data.wheels.rear.tire_width",
    "data.wheels.rear.tire_aspect_ratio",
  ],
  [WHEEL_SIZE_PATHS.upsteps]: ["data.tire.designation", "data.rim.diameter", "data.step", "data.is_oe"],
}

/** Query params the client sends, besides user_key (an API-key security scheme). */
export const WHEEL_SIZE_QUERY_PARAMS: Record<string, string[]> = {
  [WHEEL_SIZE_PATHS.makes]: ["region"],
  [WHEEL_SIZE_PATHS.models]: ["make", "region"],
  [WHEEL_SIZE_PATHS.years]: ["make", "model", "region"],
  [WHEEL_SIZE_PATHS.modifications]: ["make", "model", "year", "region"],
  [WHEEL_SIZE_PATHS.byModel]: ["make", "model", "year", "modification", "region"],
  [WHEEL_SIZE_PATHS.upsteps]: ["rim_diameter", "rim_width", "rim_offset", "section_width", "aspect_ratio", "steps_min", "steps_max"],
}

export type ListItem = { slug: string; name: string; trim?: string }

export type UpstepQuery = {
  rim_diameter: number
  rim_width: number
  rim_offset: number
  section_width: number
  aspect_ratio: number
}

type WheelFace = {
  tire?: string | null
  tire_full?: string | null
  tire_width?: number | null
  tire_aspect_ratio?: number | null
  rim_diameter?: number | null
  rim_width?: number | null
  rim_offset?: number | null
}

type WheelRow = {
  trim?: string | null
  name?: string | null
  technical?: { bolt_pattern?: string | null; centre_bore?: string | number | null } | null
  wheels?: { is_stock?: boolean | null; front?: WheelFace | null; rear?: WheelFace | null }[] | null
}

const UPSTEP_CAP = 4

export function wheelSizeUrl(path: string, query: Record<string, string | number | null | undefined>, apiKey: string) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue
    params.set(key, String(value))
  }
  params.set("user_key", apiKey)
  return `${WHEEL_SIZE_API}${path}?${params}`
}

export function byModelUrl(
  input: { make: string; model: string; year?: number | null; modification?: string | null },
  apiKey: string,
) {
  return wheelSizeUrl(
    WHEEL_SIZE_PATHS.byModel,
    {
      make: input.make,
      model: input.model,
      year: input.year ?? undefined,
      modification: input.modification && input.modification.length >= 6 ? input.modification : undefined,
      region: WHEEL_SIZE_REGION,
    },
    apiKey,
  )
}

export function upstepsUrl(query: UpstepQuery, apiKey: string) {
  return wheelSizeUrl(
    WHEEL_SIZE_PATHS.upsteps,
    {
      rim_diameter: query.rim_diameter,
      rim_width: query.rim_width,
      rim_offset: query.rim_offset,
      section_width: query.section_width,
      aspect_ratio: query.aspect_ratio,
      steps_min: 1,
      steps_max: 3,
    },
    apiKey,
  )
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
    const record = row as { slug?: string | number; name?: string | number; name_en?: string; trim?: string }
    const name = String(record.name_en || record.name || record.trim || record.slug || "").trim()
    if (!name) continue
    const trim = typeof record.trim === "string" && record.trim.trim() ? record.trim.trim() : undefined
    items.push({ slug: String(record.slug ?? name), name, ...(trim ? { trim } : {}) })
  }
  return items
}

export function matchSlug(items: ListItem[], label: string) {
  const want = slug(label)
  const hit = items.find(
    (item) => slug(item.name) === want || slug(item.slug) === want || (item.trim ? slug(item.trim) === want : false),
  )
  return hit?.slug ?? null
}

export function parseWheelSizePayload(body: unknown, input: VehicleFitmentInput): FitmentSpec | null {
  const used = rowsForTrim(body)
  if (!used.length) return null
  const wanted = input.trim?.trim()
  const matched = wanted ? used.filter((row) => trimMatches(row, wanted)) : used
  const rows = matched.length ? matched : used
  const technical = rows.find((row) => row.technical?.bolt_pattern && row.technical.bolt_pattern !== "N/A")?.technical
  if (!technical?.bolt_pattern) return null
  const diameters = new Set<number>()
  const plusDiameters = new Set<number>()
  const offsets: number[] = []
  const widths: number[] = []
  const tireSizes = new Set<string>()
  const plusTireSizes = new Set<string>()
  for (const row of rows) {
    for (const wheel of row.wheels ?? []) {
      const stock = wheel.is_stock !== false
      for (const face of [wheel.front, wheel.rear]) {
        if (!face) continue
        if (typeof face.rim_diameter === "number") {
          if (stock) diameters.add(face.rim_diameter)
          else plusDiameters.add(face.rim_diameter)
        }
        if (typeof face.rim_width === "number") widths.push(face.rim_width)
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
    widthMin: widths.length ? Math.min(...widths) : null,
    widthMax: widths.length ? Math.max(...widths) : null,
    tireSizes: [...tireSizes].sort(),
    plusTireSizes: [...plusTireSizes].sort(),
    trim: wanted && matched.length ? wanted : null,
    note: `Live fitment for this vehicle. OEM sizes come from the model search, and plus sizes come from the upstep list when that call returns. A shop still confirms offset, bore, and the exact wheel.${trimNote}`,
  }
}

/** Stock wheels that have the five numbers /v2/upsteps/ requires. */
export function originalEquipment(body: unknown, input: VehicleFitmentInput): UpstepQuery[] {
  const used = rowsForTrim(body)
  const wanted = input.trim?.trim()
  const matched = wanted ? used.filter((row) => trimMatches(row, wanted)) : used
  const rows = matched.length ? matched : used
  const queries: UpstepQuery[] = []
  const seen = new Set<string>()
  for (const row of rows) {
    for (const wheel of row.wheels ?? []) {
      if (wheel.is_stock === false) continue
      for (const face of [wheel.front, wheel.rear]) {
        const query = faceQuery(face)
        if (!query) continue
        const key = `${query.rim_diameter}|${query.rim_width}|${query.rim_offset}|${query.section_width}|${query.aspect_ratio}`
        if (seen.has(key)) continue
        seen.add(key)
        queries.push(query)
        if (queries.length >= UPSTEP_CAP) return queries
      }
    }
  }
  return queries
}

export function plusSizesFromUpsteps(body: unknown) {
  const diameters: number[] = []
  const tires: string[] = []
  for (const row of dataRows(body)) {
    if (row.is_oe === true) continue
    if (typeof row.step === "number" && row.step <= 0) continue
    if (typeof row.rim?.diameter === "number") diameters.push(row.rim.diameter)
    const tire = tireToken(row.tire?.designation)
    if (tire) tires.push(tire)
  }
  return { diameters, tires }
}

export function mergeUpsteps(spec: FitmentSpec, bodies: unknown[]): FitmentSpec {
  const diameters = new Set(spec.plusDiameters)
  const tires = new Set(spec.plusTireSizes)
  for (const body of bodies) {
    const plus = plusSizesFromUpsteps(body)
    for (const diameter of plus.diameters) {
      if (!spec.diameters.includes(diameter)) diameters.add(diameter)
    }
    for (const tire of plus.tires) {
      if (!spec.tireSizes.includes(tire)) tires.add(tire)
    }
  }
  return {
    ...spec,
    plusDiameters: [...diameters].sort((a, b) => a - b),
    plusTireSizes: [...tires].sort(),
  }
}

function rowsForTrim(body: unknown): WheelRow[] {
  return dataRows(body) as WheelRow[]
}

function dataRows(body: unknown): Array<{
  is_oe?: boolean
  step?: number
  tire?: { designation?: string }
  rim?: { diameter?: number }
  [key: string]: unknown
}> {
  const data = (body as { data?: unknown })?.data
  return Array.isArray(data) ? (data as Array<Record<string, unknown>>) : []
}

function faceQuery(face: WheelFace | null | undefined): UpstepQuery | null {
  if (!face) return null
  if (typeof face.rim_diameter !== "number" || typeof face.rim_width !== "number" || typeof face.rim_offset !== "number") {
    return null
  }
  const parsed = tireParts(face.tire) || tireParts(face.tire_full)
  const section = typeof face.tire_width === "number" ? face.tire_width : parsed?.section
  const aspect = typeof face.tire_aspect_ratio === "number" ? face.tire_aspect_ratio : parsed?.aspect
  if (typeof section !== "number" || typeof aspect !== "number") return null
  return {
    rim_diameter: face.rim_diameter,
    rim_width: face.rim_width,
    rim_offset: face.rim_offset,
    section_width: section,
    aspect_ratio: aspect,
  }
}

function tireParts(value: unknown) {
  if (typeof value !== "string") return null
  const match = value.toUpperCase().match(/(\d{3})\/(\d{2})Z?R\d{2}/)
  if (!match) return null
  return { section: Number(match[1]), aspect: Number(match[2]) }
}

export function tireToken(value: unknown) {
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

function slug(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
}
