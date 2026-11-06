import drilling from "@/data/wheel-drilling.json"
import type { FitmentBadge, FitmentCheck, FitmentSpec, WheelFitInput } from "@/lib/fitment/types"

const DRILLING = drilling as Record<string, string[]>

export function wheelDrillings(productId: string) {
  return DRILLING[productId] ?? []
}

export function wheelSizeParts(size?: string | null) {
  const match = size?.match(/^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)/i)
  if (!match) return { diameter: null as number | null, width: null as number | null }
  return { diameter: Number(match[1]), width: Number(match[2]) }
}

export function diameterOf(size?: string | null) {
  return wheelSizeParts(size).diameter
}

/** 225/40R18, 225/40ZR18, and the same token with a load index. */
export function tireToken(size?: string | null) {
  const match = size?.toUpperCase().match(/\d{3}\/\d{2}Z?R\d{2}/)
  return match ? match[0].replace("ZR", "R") : null
}

export function tireDiameter(size?: string | null) {
  const token = tireToken(size)
  const match = token?.match(/R(\d{2})$/)
  return match ? Number(match[1]) : null
}

const FIT_RANK = { fits: 0, partial: 1, mods: 2, wont: 3 } as const

/** Fits, then unverified, then spacers or mods, then Won't fit. Missing badges sort last. */
export function fitSortRank(status: FitmentBadge["status"] | null | undefined) {
  if (!status) return 3
  return FIT_RANK[status]
}

/** Hub-centric rings cover a wheel bore this many millimeters above the hub. */
const HUB_RING_MM = 15

type Checked = FitmentCheck & { hard: boolean }

/** Center bore and offset published on the catalog wheel, the same fields the product browser sends. */
export function catalogWheelFit(product: { centerBore?: number | null; offset?: number | null } | null | undefined): WheelFitInput | undefined {
  if (!product) return undefined
  const centerBore = typeof product.centerBore === "number" ? product.centerBore : null
  const offset = typeof product.offset === "number" ? product.offset : null
  if (centerBore == null && offset == null) return undefined
  return { centerBore, offset }
}

function asCheck(check: Checked): FitmentCheck {
  const { hard: _hard, ...rest } = check
  return rest
}

export function fitmentBadge(input: {
  productId: string
  size?: string | null
  spec: FitmentSpec | null
  wheel?: WheelFitInput | null
}): FitmentBadge | null {
  const spec = input.spec
  if (!spec || spec.source === "none" || !spec.boltPattern) return null
  const tire = tireToken(input.size)
  if (tire) return tireBadge(tire, spec)
  return wheelBadge(input.productId, input.size, spec, input.wheel)
}

function wheelBadge(productId: string, size: string | null | undefined, spec: FitmentSpec, wheel?: WheelFitInput | null): FitmentBadge {
  const estimated = spec.source === "estimated" ? " Estimated." : ""
  const patterns = wheelDrillings(productId)
  const parts = wheelSizeParts(size)
  const bolt = boltCheck(patterns, spec.boltPattern!)
  const diameter = diameterCheck(parts.diameter, spec)
  const width = widthCheck(parts.width, spec)
  const bore = boreCheck(spec.centerBore, wheel?.centerBore)
  const offset = offsetCheck(spec, wheel?.offset)
  const checked = [bolt, bore, diameter, width, offset]
  const hardWont = bolt.state === "mismatch" || diameter.hard || bore.hard
  const checks = checked.map(asCheck)
  const allPass = checks.every((check) => check.state === "pass")
  const status = hardWont ? "wont" : allPass ? "fits" : "partial"
  return {
    status,
    label: wheelLabel(status, checks),
    detail: `${checks.map((check) => `${check.label}: ${check.note}`).join(" ")}${estimated}`,
    checks,
  }
}

function wheelLabel(status: FitmentBadge["status"], checks: FitmentCheck[]) {
  if (status === "fits") return "Fits"
  if (status === "wont") return "Won't fit"
  const bolt = checks.find((check) => check.id === "bolt")
  const diameter = checks.find((check) => check.id === "diameter")
  if (bolt?.state === "missing") return "Bolt pattern not listed, clearance not verified"
  if (bolt?.state === "pass" && diameter?.state === "pass") return "Bolt pattern and size match, clearance not verified"
  if (bolt?.state === "pass") return "Bolt pattern matches, size not verified"
  return "Clearance not verified"
}

function boltCheck(patterns: string[], boltPattern: string): Checked {
  if (!patterns.length) {
    return {
      id: "bolt",
      label: "Bolt pattern",
      state: "missing",
      hard: false,
      note: `not listed for this wheel. This vehicle is ${boltPattern}.`,
    }
  }
  if (!patterns.includes(boltPattern)) {
    return {
      id: "bolt",
      label: "Bolt pattern",
      state: "mismatch",
      hard: true,
      note: `listed as ${patterns.join(", ")}. This vehicle is ${boltPattern}.`,
    }
  }
  return { id: "bolt", label: "Bolt pattern", state: "pass", hard: false, note: `${boltPattern} is a listed drilling.` }
}

function diameterCheck(diameter: number | null, spec: FitmentSpec): Checked {
  if (diameter == null) {
    return { id: "diameter", label: "Diameter", state: "missing", hard: false, note: "pick a size to compare with the recorded diameters." }
  }
  const known = [...spec.diameters, ...spec.plusDiameters]
  if (spec.diameters.includes(diameter) || spec.plusDiameters.includes(diameter)) {
    const kind = spec.diameters.includes(diameter) ? "factory" : "plus-size"
    return { id: "diameter", label: "Diameter", state: "pass", hard: false, note: `${diameter} in is a recorded ${kind} diameter.` }
  }
  if (!known.length) {
    return { id: "diameter", label: "Diameter", state: "missing", hard: false, note: `${diameter} in has no recorded diameter to compare with.` }
  }
  if (known.every((item) => Math.abs(item - diameter) > 2)) {
    return {
      id: "diameter",
      label: "Diameter",
      state: "mismatch",
      hard: true,
      note: `more than 2 inches from every recorded diameter (${known.join(", ")}).`,
    }
  }
  return {
    id: "diameter",
    label: "Diameter",
    state: "mismatch",
    hard: false,
    note: `${diameter} in is not a recorded diameter (${known.join(", ")}).`,
  }
}

function widthCheck(width: number | null, spec: FitmentSpec): Checked {
  if (width == null) {
    return { id: "width", label: "Width", state: "missing", hard: false, note: "the size does not include a rim width." }
  }
  if (spec.widthMin == null || spec.widthMax == null) {
    return { id: "width", label: "Width", state: "missing", hard: false, note: `${width} in has no recorded width range to compare with.` }
  }
  if (width + 0.05 < spec.widthMin || width - 0.05 > spec.widthMax) {
    return {
      id: "width",
      label: "Width",
      state: "mismatch",
      hard: false,
      note: `${width} in is outside the recorded width range (${spec.widthMin}–${spec.widthMax}).`,
    }
  }
  return { id: "width", label: "Width", state: "pass", hard: false, note: `${width} in is inside ${spec.widthMin}–${spec.widthMax}.` }
}

function boreCheck(hub: number | null, wheelBore: number | null | undefined): Checked {
  if (hub == null || wheelBore == null) {
    return { id: "bore", label: "Center bore", state: "missing", hard: false, note: "the wheel center bore or the hub bore is not in the record." }
  }
  if (wheelBore + 0.05 < hub) {
    return {
      id: "bore",
      label: "Center bore",
      state: "mismatch",
      hard: true,
      note: `smaller than the hub (${wheelBore} mm wheel, ${hub} mm hub).`,
    }
  }
  if (wheelBore - hub <= HUB_RING_MM) {
    return { id: "bore", label: "Center bore", state: "pass", hard: false, note: `${wheelBore} mm clears the ${hub} mm hub.` }
  }
  return {
    id: "bore",
    label: "Center bore",
    state: "mismatch",
    hard: false,
    note: `${wheelBore} mm is more than ${HUB_RING_MM} mm above the ${hub} mm hub.`,
  }
}

function offsetCheck(spec: FitmentSpec, offset: number | null | undefined): Checked {
  if (spec.offsetMin == null || spec.offsetMax == null || offset == null) {
    return { id: "offset", label: "Offset", state: "missing", hard: false, note: "the wheel offset or the recorded offset range is missing." }
  }
  if (offset < spec.offsetMin || offset > spec.offsetMax) {
    return {
      id: "offset",
      label: "Offset",
      state: "mismatch",
      hard: false,
      note: `${offset} mm is outside the recorded range (${spec.offsetMin}–${spec.offsetMax}).`,
    }
  }
  return { id: "offset", label: "Offset", state: "pass", hard: false, note: `${offset} mm is inside ${spec.offsetMin}–${spec.offsetMax}.` }
}

function tireBadge(tire: string, spec: FitmentSpec): FitmentBadge {
  const estimated = spec.source === "estimated" ? " Estimated." : ""
  const diameter = tireDiameter(tire)
  if (spec.tireSizes.includes(tire)) {
    return {
      status: "fits",
      label: "Fits",
      detail: `${tire} is a factory tire size in this fitment record.${estimated}`,
      checks: [],
    }
  }
  if (spec.plusTireSizes.includes(tire)) {
    return {
      status: "mods",
      label: "Fits with spacers or mods",
      detail: `${tire} is a plus size in this fitment record, not a factory tire.${estimated}`,
      checks: [],
    }
  }
  if (diameter && spec.diameters.includes(diameter)) {
    return {
      status: "fits",
      label: "Fits",
      detail: `${tire} uses a ${diameter} in wheel, which is a recorded factory diameter. The exact tire may still differ.${estimated}`,
      checks: [],
    }
  }
  if (diameter && spec.plusDiameters.includes(diameter)) {
    return {
      status: "mods",
      label: "Fits with spacers or mods",
      detail: `${tire} uses a ${diameter} in plus-size wheel from this fitment record.${estimated}`,
      checks: [],
    }
  }
  const known = [...spec.diameters, ...spec.plusDiameters]
  if (diameter && known.length && known.every((item) => Math.abs(item - diameter) > 3)) {
    return {
      status: "wont",
      label: "Won't fit",
      detail: `${tire} is more than 3 inches away from every recorded wheel diameter (${known.join(", ")}).${estimated}`,
      checks: [],
    }
  }
  return {
    status: "mods",
    label: "Fits with spacers or mods",
    detail: `${tire} is not one of the recorded tire sizes. A shop confirms it before you render.${estimated}`,
    checks: [],
  }
}

/** Sizes whose badge is not Won't fit. An unknown vehicle keeps the catalog list. */
export function offeredWheelSizes(productId: string, sizes: string[], spec: FitmentSpec | null) {
  if (!spec || spec.source === "none" || !spec.boltPattern) return sizes
  return sizes.filter((size) => fitmentBadge({ productId, size, spec })?.status !== "wont")
}

/** Factory diameter nearest the middle of the fitment record, then the closest offered size. */
export function preferredFitSize(productId: string, sizes: string[], spec: FitmentSpec | null) {
  const offered = offeredWheelSizes(productId, sizes, spec)
  if (!offered.length) return undefined
  const targets = spec?.diameters?.length ? spec.diameters : spec?.plusDiameters ?? []
  if (!targets.length) return offered[offered.length - 1]
  const target = targets[Math.floor((targets.length - 1) / 2)]
  let best = offered[0]
  let bestDist = Number.POSITIVE_INFINITY
  for (const size of offered) {
    const diameter = diameterOf(size)
    if (diameter == null) continue
    const dist = Math.abs(diameter - target)
    if (dist < bestDist) {
      best = size
      bestDist = dist
    }
  }
  return best
}

export function wontFitYour(make?: string | null, model?: string | null) {
  const name = [make, model].map((part) => part?.trim()).filter(Boolean).join(" ")
  return name ? `Won't fit your ${name}` : "Won't fit"
}
