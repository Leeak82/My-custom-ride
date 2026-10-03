import { catalog, interiorSection, productMatchesVehicle, type CategoryId, type InteriorSection, type Product, type VehicleQuery } from "@/lib/catalog"
import { buildFallback } from "@/lib/mod-fallbacks"

const CUSTOM_IDS = new Set(["paint-custom", "caliper-custom"])

export type ModGroup = {
  id: string
  label: string
  category: CategoryId
  section?: InteriorSection
}

/** Car categories, including finishes that apply to any vehicle. */
export const MOD_GROUPS: ModGroup[] = [
  { id: "wheels", label: "Wheels", category: "wheels" },
  { id: "tires", label: "Tires", category: "tires" },
  { id: "paint", label: "Paint", category: "paint" },
  { id: "wrap", label: "Wrap", category: "wrap" },
  { id: "tint", label: "Tint", category: "tint" },
  { id: "stance", label: "Stance", category: "stance" },
  { id: "bodykit", label: "Body", category: "bodykit" },
  { id: "lights", label: "Lights", category: "lights" },
  { id: "calipers", label: "Calipers", category: "calipers" },
  { id: "underglow", label: "Underglow", category: "underglow" },
  { id: "decal", label: "Decals", category: "decal" },
  { id: "fleet", label: "Fleet", category: "fleet" },
  { id: "seats", label: "Seats", category: "interior", section: "seats" },
  { id: "steering", label: "Steering", category: "interior", section: "steering" },
  { id: "upholstery", label: "Upholstery", category: "upholstery" },
  { id: "headliner", label: "Headliner", category: "upholstery", section: "headliner" },
  { id: "carpet", label: "Carpet", category: "upholstery", section: "floor" },
  { id: "audio", label: "Audio", category: "audio" },
]

/** Motorcycle categories only. Shared finishes stay, car-only groups do not. */
const MOTO_GROUPS: ModGroup[] = [
  { id: "mwheels", label: "Wheels", category: "mwheels" },
  { id: "exhaust", label: "Exhaust", category: "exhaust" },
  { id: "graphics", label: "Graphics", category: "graphics" },
  { id: "mlights", label: "Lights", category: "mlights" },
  { id: "mseats", label: "Seats", category: "mseats" },
  { id: "bars", label: "Bars", category: "bars" },
  { id: "levers", label: "Levers", category: "levers" },
  { id: "screen", label: "Screen", category: "screen" },
  { id: "tank", label: "Tank", category: "tank" },
  { id: "paint", label: "Paint", category: "paint" },
  { id: "decal", label: "Decals", category: "decal" },
  { id: "fleet", label: "Fleet", category: "fleet" },
]

const GROUP_DESCRIPTIONS: Record<string, string> = {
  wheels: "Finishes, spoke styles, and sizes",
  mwheels: "Wheel styles and finishes",
  tires: "Street and off-road tread",
  paint: "Colors and paint finishes",
  wrap: "Vinyl colors and textures",
  tint: "Window shades",
  stance: "Lowering and ride height",
  bodykit: "Lips, skirts, and spoilers",
  lights: "Headlights and lighting upgrades",
  calipers: "Brake caliper colors",
  underglow: "Lighting beneath your ride",
  decal: "Stripes, lettering, and graphics",
  fleet: "Business logos and branding",
  seats: "Seat styles and finishes",
  steering: "Steering wheel upgrades",
  upholstery: "Cabin materials and stitching",
  headliner: "Roof lining materials",
  carpet: "Floor coverings and mats",
  audio: "Speakers and cabin audio",
  exhaust: "Exhaust styles and finishes",
  graphics: "Motorcycle graphics and decals",
  mlights: "Headlights and signals",
  mseats: "Seat materials and styles",
  bars: "Handlebars and controls",
  levers: "Brake and clutch levers",
  screen: "Windscreens and fairings",
  tank: "Tank colors and finishes",
}

export function modGroupDescription(group: ModGroup) {
  return GROUP_DESCRIPTIONS[group.id] || "Choose your options"
}

export function modGroups(vehicleClass?: "car" | "motorcycle" | null): ModGroup[] {
  return vehicleClass === "motorcycle" ? MOTO_GROUPS : MOD_GROUPS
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

