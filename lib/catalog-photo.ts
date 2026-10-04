const CATEGORY_PHOTOS = new Set([
  "wheels",
  "tires",
  "paint",
  "wrap",
  "tint",
  "stance",
  "bodykit",
  "lights",
  "calipers",
  "underglow",
  "decal",
  "fleet",
  "seats",
  "steering",
  "upholstery",
  "headliner",
  "carpet",
  "audio",
  "mwheels",
  "exhaust",
  "graphics",
  "mlights",
  "mseats",
  "bars",
  "levers",
  "screen",
  "tank",
])

/** File id for a category tile or the photograph a part card uses when it has no product photo. */
export function categoryPhotoId(category: string, section?: string | null) {
  if (category === "interior" && section === "steering") return "steering"
  if (category === "interior") return "seats"
  if (category === "upholstery" && section === "headliner") return "headliner"
  if (category === "upholstery" && (section === "floor" || section === "carpet")) return "carpet"
  if (CATEGORY_PHOTOS.has(category)) return category
  return "wheels"
}

export function categoryPhotoUrl(category: string, section?: string | null) {
  return `/catalog/categories/${categoryPhotoId(category, section)}.jpg`
}

export function groupPhotoUrl(groupId: string) {
  return `/catalog/categories/${CATEGORY_PHOTOS.has(groupId) ? groupId : categoryPhotoId(groupId)}.jpg`
}

/** One photograph per catalog product. The category photo is only a missing-file fallback. */
const PRODUCT_PHOTO_FALLBACKS: Record<string, string> = {
  "custom-fleet": "fleet-doors",
  "custom-tint": "tint-35",
  "generic-mwheels": "pm-revolution-touring",
}

export function productPhotoUrl(productId: string) {
  return `/catalog/products/${PRODUCT_PHOTO_FALLBACKS[productId] || productId}.jpg`
}
