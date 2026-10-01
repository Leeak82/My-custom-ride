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

const FIT_RANK = { fits: 0, check: 1, wont: 2 } as const

/** Fits, then Check, then Won't fit. Missing badges sort last. */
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
  const patterns = wheelDrillings(input.productId)
  const estimated = spec.source === "estimated" ? " Estimated." : ""
  if (!patterns.length) {
    return {
      status: "check",
      label: "Check with shop",
      detail: `This vehicle is ${spec.boltPattern}. The catalog does not list this wheel's drilling.${estimated}`,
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
  if (diameter && spec.diameters.length && !spec.diameters.some((oem) => Math.abs(oem - diameter) <= 1)) {
    return {
      status: "check",
      label: "Check with shop",
      detail: `${spec.boltPattern} matches. ${diameter} in is outside the recorded factory diameters (${spec.diameters.join(", ")}).${estimated}`,
    }
  }
  return {
    status: "fits",
    label: "Fits",
    detail: `${spec.boltPattern} is one of the drillings this wheel is sold in. Confirm the offset and that this size exists in that drilling.${estimated}`,
  }
}
