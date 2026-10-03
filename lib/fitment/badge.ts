import drilling from "@/data/wheel-drilling.json"
import type { FitmentBadge, FitmentSpec } from "@/lib/fitment/types"

const DRILLING = drilling as Record<string, string[]>

export function wheelDrillings(productId: string) {
  return DRILLING[productId] ?? []
}

export function diameterOf(size?: string | null) {
  const match = size?.match(/^(\d+(?:\.\d+)?)x/)
  return match ? Number(match[1]) : null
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

const FIT_RANK = { fits: 0, mods: 1, wont: 2 } as const

/** Fits, then spacers or mods, then Won't fit. Missing badges sort last. */
export function fitSortRank(status: FitmentBadge["status"] | null | undefined) {
  if (!status) return 3
  return FIT_RANK[status]
}

export function fitmentBadge(input: {
  productId: string
  size?: string | null
  spec: FitmentSpec | null
}): FitmentBadge | null {
  const spec = input.spec
  if (!spec || spec.source === "none" || !spec.boltPattern) return null
  const tire = tireToken(input.size)
  if (tire) return tireBadge(tire, spec)
  const estimated = spec.source === "estimated" ? " Estimated." : ""
  const patterns = wheelDrillings(input.productId)
  if (!patterns.length) {
    return {
      status: "mods",
      label: "Fits with spacers or mods",
      detail: `This vehicle is ${spec.boltPattern}. The catalog does not list this wheel's drilling, so a shop confirms the pattern before you render.${estimated}`,
    }
  }
  if (!patterns.includes(spec.boltPattern)) {
    return {
      status: "wont",
      label: "Won't fit",
      detail: `Listed drillings are ${patterns.join(", ")}. This vehicle is ${spec.boltPattern}.${estimated}`,
    }
  }
  const diameter = diameterOf(input.size)
  if (!diameter) {
    return {
      status: "fits",
      label: "Fits",
      detail: `${spec.boltPattern} is one of the drillings this wheel is sold in. Pick a size to compare it with the factory diameters.${estimated}`,
    }
  }
  if (spec.diameters.includes(diameter)) {
    return {
      status: "fits",
      label: "Fits",
      detail: `${spec.boltPattern} matches, and ${diameter} in is a recorded factory diameter. Confirm the offset and that this size exists in that drilling.${estimated}`,
    }
  }
  if (spec.plusDiameters.includes(diameter)) {
    return {
      status: "mods",
      label: "Fits with spacers or mods",
      detail: `${spec.boltPattern} matches. ${diameter} in is a plus size in the fitment record, not a factory diameter (${spec.diameters.join(", ") || "none listed"}).${estimated}`,
    }
  }
  if (spec.diameters.some((oem) => Math.abs(oem - diameter) <= 1)) {
    return {
      status: "fits",
      label: "Fits",
      detail: `${spec.boltPattern} matches, and ${diameter} in is within an inch of a factory diameter (${spec.diameters.join(", ")}). Confirm the offset.${estimated}`,
    }
  }
  const known = [...spec.diameters, ...spec.plusDiameters]
  if (known.length && known.every((item) => Math.abs(item - diameter) > 2)) {
    return {
      status: "wont",
      label: "Won't fit",
      detail: `${diameter} in is more than 2 inches from every recorded diameter (${known.join(", ")}).${estimated}`,
    }
  }
  return {
    status: "mods",
    label: "Fits with spacers or mods",
    detail: `${spec.boltPattern} matches. ${diameter} in is outside the recorded factory diameters (${spec.diameters.join(", ") || "none listed"}).${estimated}`,
  }
}

function tireBadge(tire: string, spec: FitmentSpec): FitmentBadge {
  const estimated = spec.source === "estimated" ? " Estimated." : ""
  const diameter = tireDiameter(tire)
  if (spec.tireSizes.includes(tire)) {
    return {
      status: "fits",
      label: "Fits",
      detail: `${tire} is a factory tire size in this fitment record.${estimated}`,
    }
  }
  if (spec.plusTireSizes.includes(tire)) {
    return {
      status: "mods",
      label: "Fits with spacers or mods",
      detail: `${tire} is a plus size in this fitment record, not a factory tire.${estimated}`,
    }
  }
  if (diameter && spec.diameters.includes(diameter)) {
    return {
      status: "fits",
      label: "Fits",
      detail: `${tire} uses a ${diameter} in wheel, which is a recorded factory diameter. The exact tire may still differ.${estimated}`,
    }
  }
  if (diameter && spec.plusDiameters.includes(diameter)) {
    return {
      status: "mods",
      label: "Fits with spacers or mods",
      detail: `${tire} uses a ${diameter} in plus-size wheel from this fitment record.${estimated}`,
    }
  }
  const known = [...spec.diameters, ...spec.plusDiameters]
  if (diameter && known.length && known.every((item) => Math.abs(item - diameter) > 3)) {
    return {
      status: "wont",
      label: "Won't fit",
      detail: `${tire} is more than 3 inches away from every recorded wheel diameter (${known.join(", ")}).${estimated}`,
    }
  }
  return {
    status: "mods",
    label: "Fits with spacers or mods",
    detail: `${tire} is not one of the recorded tire sizes. A shop confirms it before you render.${estimated}`,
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
