import type { CategoryId, InteriorSection } from "@/lib/catalog"

/** Regions a cabin photo can be about. Exterior photos stay null. */
export const CABIN_REGIONS = ["headliner", "carpet", "trunk", "seats", "dash", "unknown"] as const
export type CabinRegion = (typeof CABIN_REGIONS)[number]

export function parseCabinRegion(value: unknown, kind: "interior" | "exterior"): CabinRegion | null {
  if (kind !== "interior") return null
  const text = typeof value === "string" ? value.trim().toLowerCase() : ""
  if (text === "floor" || text === "cargo") {
    return text === "floor" ? "carpet" : "trunk"
  }
  if ((CABIN_REGIONS as readonly string[]).includes(text)) return text as CabinRegion
  return null
}

/** Where a recognized cabin area opens in the catalog. Seats and dash stay on the interior tab. */
export function categoryForCabinRegion(
  region: CabinRegion | null,
): { category: CategoryId; section: InteriorSection } | null {
  if (region === "headliner") return { category: "upholstery", section: "headliner" }
  if (region === "carpet") return { category: "upholstery", section: "floor" }
  if (region === "trunk") return { category: "audio", section: "cargo" }
  return null
}

export function cabinRegionLabel(region: CabinRegion | null) {
  if (region === "headliner") return "Headliner"
  if (region === "carpet") return "Carpet or floor"
  if (region === "trunk") return "Trunk or cargo"
  if (region === "seats") return "Seats"
  if (region === "dash") return "Dash"
  if (region === "unknown") return "Not identified"
  return "Not identified"
}
