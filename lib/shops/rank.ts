import { NEARBY_MILES, categoryMatchesKind, mapLink, milesBetween, normalizeState, sameState, type GeoPoint } from "@/lib/shops/geo"
import type { NearbyPlace } from "@/lib/shops/overpass"
import type { ShopHit } from "@/lib/shops/types"

export function isDemoShop(shop: { slug?: string | null; id?: string | null; demo?: boolean | null }) {
  if (shop.demo) return true
  const slug = (shop.slug || shop.id || "").toLowerCase()
  return slug === "northline"
}

export function assembleNearby(input: {
  origin: GeoPoint
  kind: string
  partners: Array<ShopHit & { lat?: number | null; lon?: number | null; state?: string | null; demo?: boolean }>
  places: NearbyPlace[]
}): ShopHit[] {
  const hits: ShopHit[] = []
  for (const partner of input.partners) {
    if (isDemoShop(partner)) continue
    if (partner.lat == null || partner.lon == null) continue
    const state = partner.state || ""
    if (state && !sameState(state, input.origin.state)) continue
    const distanceMiles = milesBetween(input.origin, { lat: partner.lat, lon: partner.lon })
    if (distanceMiles > NEARBY_MILES) continue
    hits.push({
      ...partner,
      partner: true,
      source: "partner",
      city: partner.city || input.origin.city,
      state: normalizeState(state) || input.origin.state,
      distanceMiles,
      category: partner.category || categoryFromKinds(partner.kinds),
      mapsUrl: partner.mapsUrl || mapLink(partner.lat, partner.lon, partner.name),
    })
  }
  for (const place of input.places) {
    if (place.state && !sameState(place.state, input.origin.state)) continue
    const distanceMiles = milesBetween(input.origin, place)
    if (distanceMiles > NEARBY_MILES) continue
    hits.push({
      id: place.id,
      name: place.name,
      address: place.address,
      city: place.city || input.origin.city,
      zip: null,
      state: place.state ? normalizeState(place.state) || input.origin.state : input.origin.state,
      kinds: [],
      partner: false,
      source: place.source === "google-places" ? "google-places" : "overpass",
      mapsUrl: place.mapsUrl || mapLink(place.lat, place.lon, place.name),
      phone: place.phone,
      category: place.category,
      distanceMiles,
      lat: place.lat,
      lon: place.lon,
    })
  }
  const ranked = dedupe(hits).sort((a, b) => {
    const partner = Number(b.partner) - Number(a.partner)
    if (partner) return partner
    const match = Number(categoryMatchesKind(b.category || "", input.kind)) - Number(categoryMatchesKind(a.category || "", input.kind))
    if (match) return match
    const parts = Number((a.category === "Parts")) - Number((b.category === "Parts"))
    if (parts) return parts
    return (a.distanceMiles ?? 99) - (b.distanceMiles ?? 99)
  })
  return ranked.slice(0, 12)
}

function categoryFromKinds(kinds: string[]) {
  if (kinds.includes("tint")) return "Tint"
  if (kinds.includes("wrap")) return "Wrap"
  if (kinds.includes("audio")) return "Audio"
  if (kinds.includes("motorcycle")) return "Motorcycle"
  if (kinds.includes("wheels")) return "Wheels"
  return "Shop"
}

function dedupe(shops: ShopHit[]) {
  const kept: ShopHit[] = []
  for (const shop of shops) {
    const name = shop.name.trim().toLowerCase()
    const duplicate = kept.some((other) => {
      if (other.name.trim().toLowerCase() !== name) return false
      if (other.lat == null || shop.lat == null || other.lon == null || shop.lon == null) return true
      return Math.abs(other.lat - shop.lat) < 0.02 && Math.abs(other.lon - shop.lon) < 0.02
    })
    if (!duplicate) kept.push(shop)
  }
  return kept
}
