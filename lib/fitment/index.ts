import localRows from "@/data/fitment-local.json"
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

const ROWS = (localRows as { rows: LocalRow[] }).rows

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
    offsetMin: null,
    offsetMax: null,
    note: "Estimated from a curated OEM list, not a live fitment call.",
  }
}

export async function lookupFitment(input: VehicleFitmentInput): Promise<FitmentSpec> {
  const key = process.env.WHEEL_SIZE_API_KEY
  if (key && input.make && input.model) {
    try {
      const live = await lookupWheelSize(input, key)
      if (live) return live
    } catch (error) {
      const fallback = lookupLocalFitment(input)
      if (fallback) {
        return { ...fallback, note: `Wheel-Size request failed (${error instanceof Error ? error.message : "error"}). Showing the curated estimate.` }
      }
      return empty(`Wheel-Size request failed and this vehicle is not in the local list.`)
    }
  }
  return lookupLocalFitment(input) ?? empty("No fitment record for this vehicle. A live lookup is not available right now.")
}

function empty(note: string): FitmentSpec {
  return {
    source: "none",
    boltPattern: null,
    centerBore: null,
    diameters: [],
    offsetMin: null,
    offsetMax: null,
    note,
  }
}

async function lookupWheelSize(input: VehicleFitmentInput, key: string): Promise<FitmentSpec | null> {
  const params = new URLSearchParams({
    make: slug(input.make || ""),
    model: slug(input.model || ""),
    user_key: key,
    region: "usdm",
  })
  if (input.year) params.set("year", String(input.year))
  const response = await fetch(`https://api.wheel-size.com/v2/search/by_model/?${params}`, {
    headers: { accept: "application/json" },
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const body = (await response.json()) as {
    data?: {
      technical?: { bolt_pattern?: string; centre_bore?: string }
      wheels?: { is_stock?: boolean; front?: { rim_diameter?: number | null; rim_offset?: number | null } }[]
    }[]
  }
  const rows = body.data ?? []
  if (!rows.length) return null
  const technical = rows.find((row) => row.technical?.bolt_pattern && row.technical.bolt_pattern !== "N/A")?.technical
  if (!technical?.bolt_pattern) return null
  const diameters = new Set<number>()
  const offsets: number[] = []
  for (const row of rows) {
    for (const wheel of row.wheels ?? []) {
      if (!wheel.is_stock) continue
      const diameter = wheel.front?.rim_diameter
      const offset = wheel.front?.rim_offset
      if (typeof diameter === "number") diameters.add(diameter)
      if (typeof offset === "number") offsets.push(offset)
    }
  }
  const bore = Number(technical.centre_bore)
  return {
    source: "wheel-size",
    boltPattern: technical.bolt_pattern,
    centerBore: Number.isFinite(bore) ? bore : null,
    diameters: [...diameters].sort((a, b) => a - b),
    offsetMin: offsets.length ? Math.min(...offsets) : null,
    offsetMax: offsets.length ? Math.max(...offsets) : null,
    note: "Live Wheel-Size.com OEM data.",
  }
}

function slug(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
}
