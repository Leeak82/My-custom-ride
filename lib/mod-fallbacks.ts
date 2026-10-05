import type { CategoryId, Product, Retailer } from "@/lib/catalog"

const RETAIL: Retailer[] = []

const GENERIC_MODEL: Record<string, string> = {
  wheels: "Black multi-spoke 20 in",
  tires: "All-season tire",
  wrap: "Gloss black wrap",
  tint: "35% tint",
  stance: "1 inch lift",
  bodykit: "Body kit",
  lights: "LED headlights",
  interior: "Seat covers",
  upholstery: "Black upholstery",
  audio: "12 inch subwoofer",
  paint: "Gloss black respray",
  decal: "Side decal",
  fleet: "Door logo",
  calipers: "Red calipers",
  underglow: "White underglow",
  exhaust: "Slip-on exhaust",
  mwheels: "Black cast wheel",
  graphics: "Graphics kit",
  mlights: "LED signals",
  mseats: "Black seat",
  bars: "Handlebar",
  levers: "Clutch lever",
  screen: "Windscreen",
  tank: "Tank pad",
}

const GENERIC_VISUAL: Record<string, string> = {
  wheels: "a generic black multi-spoke 20 inch wheel in the existing tire",
  tires: "a generic all-season tire in the existing wheel arch",
  wrap: "a generic gloss black vinyl wrap on the painted panels",
  tint: "generic window film at about 35 percent visible light",
  stance: "the body sitting about 1 inch higher, with the tires staying planted",
  bodykit: "a generic front lip and side skirts on the vehicle in the photo",
  lights: "generic LED projector headlights in the stock lamp openings",
  interior: "generic black seat covers on the existing seats",
  upholstery: "generic black leather on the existing seats",
  audio: "a generic 12 inch subwoofer in a sealed box in the cargo area",
  paint: "a generic gloss black respray on the painted panels",
  decal: "a generic side decal on the door",
  fleet: "a generic door logo on the front doors",
  calipers: "generic red brake calipers behind the spokes",
  underglow: "a generic white glow under the vehicle",
  exhaust: "a generic slip-on muffler in the stock muffler position",
  mwheels: "a generic black multi-spoke motorcycle wheel",
  graphics: "a generic graphics kit on the bodywork",
  mlights: "generic LED turn signals in the stock housings",
  mseats: "a generic black motorcycle seat in the stock position",
  bars: "a generic handlebar in the existing clamps",
  levers: "a generic short clutch lever on the left perch",
  screen: "a generic light-smoke windscreen",
  tank: "a generic black tank pad on the knee area",
}

export function fallbackById(id: string): Product | null {
  const kind = id.startsWith("generic-") ? "generic" : id.startsWith("custom-") ? "custom" : null
  if (!kind) return null
  const category = id.slice(kind.length + 1) as CategoryId
  if (!GENERIC_MODEL[category] && kind === "generic") return null
  return buildFallback(category, kind)
}

export function buildFallback(category: CategoryId, kind: "generic" | "custom"): Product {
  const custom = kind === "custom"
  const product: Product = {
    id: `${kind}-${category}`,
    category,
    region: category === "interior" ? "seats" : category === "upholstery" ? "seats" : category,
    brand: custom ? "Custom" : "Generic",
    model: custom ? "Describe your mod" : GENERIC_MODEL[category] || "Generic option",
    phase: category === "interior" || category === "upholstery" ? 2 : 1,
    about: custom
      ? "Type the change you want. This is a preview, not a catalog part."
      : "A generic option for this category when no catalog part matches the vehicle.",
    priceNote: "Preview only. Not a catalog SKU.",
    searchQuery: custom ? `custom ${category}` : `generic ${category}`,
    retailers: RETAIL,
    visual: custom
      ? `the modification described for the ${category} area`
      : GENERIC_VISUAL[category] || `a generic ${category} change`,
    finishes: category === "wheels" || category === "mwheels" ? ["Matte Black"] : category === "paint" ? ["gloss"] : undefined,
    sizes: category === "wheels" ? ["20x9"] : category === "tires" ? ["265/60R20"] : category === "mwheels" ? ["17x3.5"] : undefined,
    hex:
      category === "paint" || category === "decal"
        ? "#1A1A1A"
        : category === "calipers"
          ? "#E10600"
          : category === "underglow"
            ? "#F5F5F2"
            : undefined,
    // Generic stance defaults to a 1 inch lift. buildFallback has no vehicle, and fallbackById must rebuild the
    // same product on the server from its id alone, so it cannot flip per vehicle. Cars still see drop kits:
    // offersForCategory only adds the generic tile when no catalog stance part matches the vehicle, and the
    // Eibach/H&R/B14 drops match cars. Owner text on a custom stance ("2 inch drop") wins via stanceRequest.
    inches: category === "stance" ? 1 : undefined,
    code: category === "wrap" ? "GENERIC" : undefined,
    films: category === "tint" ? ["ceramic"] : undefined,
    vlt: category === "tint" ? 35 : undefined,
  }
  return product
}
