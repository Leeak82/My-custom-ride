import { catalog, interiorSection, productMatchesVehicle, type CategoryId, type InteriorSection, type Product, type VehicleQuery } from "@/lib/catalog"
import { buildFallback } from "@/lib/mod-fallbacks"

const CUSTOM_IDS = new Set(["paint-custom", "caliper-custom"])

export type ModGroup = {
  id: string
  label: string
  category: CategoryId
  section?: InteriorSection
}

/** Every mod a driver can open, including interior pieces that live inside a catalog category. */
export const MOD_GROUPS: ModGroup[] = [
  { id: "wheels", label: "Wheels", category: "wheels" },
  { id: "tires", label: "Tires", category: "tires" },
  { id: "paint", label: "Paint / respray", category: "paint" },
  { id: "wrap", label: "Wrap", category: "wrap" },
  { id: "tint", label: "Tint", category: "tint" },
  { id: "stance", label: "Lowering / lift", category: "stance" },
  { id: "bodykit", label: "Body kits", category: "bodykit" },
  { id: "lights", label: "Lights", category: "lights" },
  { id: "calipers", label: "Calipers", category: "calipers" },
  { id: "underglow", label: "Underglow", category: "underglow" },
  { id: "decal", label: "Decals", category: "decal" },
  { id: "fleet", label: "Fleet logo", category: "fleet" },
  { id: "seats", label: "Seats", category: "interior", section: "seats" },
  { id: "steering", label: "Steering wheel", category: "interior", section: "steering" },
  { id: "upholstery", label: "Upholstery", category: "upholstery" },
  { id: "headliner", label: "Headliner", category: "upholstery", section: "headliner" },
  { id: "carpet", label: "Carpet", category: "upholstery", section: "floor" },
  { id: "audio", label: "Audio / sub", category: "audio" },
]

export function modGroups(): ModGroup[] {
  const seen = new Set(MOD_GROUPS.map((group) => group.category))
  const rest = catalog.categories
    .filter((category) => !seen.has(category.id))
    .map((category) => ({
      id: category.id,
      label: category.audience === "motorcycle" ? `${category.label} · motorcycle` : category.label,
      category: category.id,
    }))
  return [...MOD_GROUPS, ...rest]
}

function isSpecific(product: Product) {
  if (product.id.startsWith("generic-") || product.id.startsWith("custom-")) return false
  if (CUSTOM_IDS.has(product.id)) return false
  return true
}

/** Catalog matches, plus a generic and a describe-your-mod option when nothing specific fits. */
export function offersForCategory(
  category: CategoryId,
  vehicle: VehicleQuery | null | undefined,
  section?: InteriorSection | null,
): Product[] {
  const matched = catalog.products.filter((product) => {
    if (product.category !== category || !productMatchesVehicle(product, vehicle)) return false
    if (section && (category === "interior" || category === "upholstery")) return interiorSection(product) === section
    return true
  })
  const specific = matched.filter(isSpecific)
  const customAlready = matched.some((product) => CUSTOM_IDS.has(product.id) || product.id.startsWith("custom-"))
  const rows = [...matched]
  if (!specific.length) rows.push(withSection(buildFallback(category, "generic"), section))
  if (!customAlready) rows.push(withSection(buildFallback(category, "custom"), section))
  return rows
}

function withSection(product: Product, section?: InteriorSection | null): Product {
  if (!section) return product
  return { ...product, region: section, section }
}
