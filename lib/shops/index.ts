import { readEnv } from "@/lib/ai/providers"
import { ensureReady } from "@/lib/bootstrap"
import { prisma } from "@/lib/db"
import { geocodeZip } from "@/lib/shops/geocode"
import { mapLink, milesBetween, type GeoPoint } from "@/lib/shops/geo"
import { searchPhoton } from "@/lib/shops/photon"
import { searchOverpass, type NearbyPlace } from "@/lib/shops/overpass"
import { assembleNearby, isDemoShop } from "@/lib/shops/rank"
import type { ShopHit } from "@/lib/shops/types"

export type { ShopHit } from "@/lib/shops/types"
export { isDemoShop } from "@/lib/shops/rank"

const nearbyCache = new Map<string, { at: number; places: NearbyPlace[] }>()
const NEARBY_TTL_MS = 6 * 60 * 60 * 1000

export const SHOP_EMPTY_NOTE = "No shops within 25 miles yet."

export async function listPartnerShops(): Promise<ShopHit[]> {
  await ensureReady()
  const rows = await prisma.shop.findMany({ where: { active: true, demo: false }, orderBy: { name: "asc" } })
  return rows.filter((shop) => !isDemoShop(shop)).map((shop) => ({
    id: shop.slug,
    name: shop.name,
    address: null,
    city: shop.city,
    zip: shop.zip || null,
    kinds: shop.categories.split(",").map((item) => item.trim()).filter(Boolean),
    partner: true,
    source: "partner" as const,
    mapsUrl: null,
    demo: shop.demo,
  }))
}

export function mergeShops(partners: ShopHit[], places: ShopHit[]) {
  const seen = new Set(partners.map((shop) => shop.name.trim().toLowerCase()))
  const extra = places.filter((shop) => {
    const key = shop.name.trim().toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  return [...partners, ...extra]
}

export async function findShops(
  input: { zip?: string | null; kind?: string | null },
  hooks?: {
    geocode?: (zip: string) => Promise<GeoPoint | null>
    nearby?: (origin: GeoPoint) => Promise<NearbyPlace[]>
  },
): Promise<{
  shops: ShopHit[]
  source: "nearby"
  note: string
  place: { city: string; state: string } | null
}> {
  const kind = input.kind?.trim() || "wheels"
  const zip = (input.zip ?? "").trim().slice(0, 5)
  if (!/^\d{5}$/.test(zip)) {
    return { shops: [], source: "nearby", note: "Enter a 5-digit ZIP to find shops near you.", place: null }
  }
  const geocode = hooks?.geocode ?? (process.env.VITEST ? async () => null : geocodeZip)
  let origin: GeoPoint | null = null
  try {
    origin = await geocode(zip)
  } catch {
    origin = null
  }
  if (!origin) {
    return { shops: [], source: "nearby", note: SHOP_EMPTY_NOTE, place: null }
  }
  const partners = await locatedPartners(origin, hooks?.geocode)
  let places: NearbyPlace[] = []
  try {
    places = hooks?.nearby ? await hooks.nearby(origin) : await cachedNearby(origin)
  } catch (error) {
    console.error(JSON.stringify({ event: "shop_search_failed", message: error instanceof Error ? error.message.slice(0, 200) : "failed" }))
    places = []
  }
  const shops = assembleNearby({ origin, kind, partners, places })
  return {
    shops,
    source: "nearby",
    note: shops.length ? `Within 25 miles of ${origin.city || zip}.` : SHOP_EMPTY_NOTE,
    place: { city: origin.city, state: origin.state },
  }
}

async function locatedPartners(origin: GeoPoint, geocode?: (zip: string) => Promise<GeoPoint | null>) {
  const lookup = geocode ?? (process.env.VITEST ? async () => null : geocodeZip)
  const partners = await listPartnerShops()
  const located = []
  for (const partner of partners) {
    if (!partner.zip) continue
    const geo = await lookup(partner.zip).catch(() => null)
    if (!geo) continue
    located.push({
      ...partner,
      lat: geo.lat,
      lon: geo.lon,
      state: geo.state,
      city: cityName(partner.city) || geo.city,
      distanceMiles: milesBetween(origin, geo),
    })
  }
  return located
}

async function cachedNearby(origin: GeoPoint) {
  const key = `${origin.lat.toFixed(2)},${origin.lon.toFixed(2)}`
  const cached = nearbyCache.get(key)
  if (cached && Date.now() - cached.at < NEARBY_TTL_MS) return cached.places
  const keyPresent = readEnv("GOOGLE_PLACES_API_KEY")
  let places: NearbyPlace[] = []
  if (keyPresent) {
    try {
      places = await searchPlaces(origin, keyPresent)
    } catch (error) {
      console.error(JSON.stringify({ event: "places_failed", message: errorText(error) }))
    }
  }
  if (!places.length) {
    try {
      places = await searchOverpass(origin)
    } catch (error) {
      console.error(JSON.stringify({ event: "overpass_failed", message: errorText(error) }))
    }
  }
  if (!places.length) {
    try {
      places = await searchPhoton(origin)
    } catch (error) {
      console.error(JSON.stringify({ event: "photon_failed", message: errorText(error) }))
    }
  }
  if (places.length) nearbyCache.set(key, { at: Date.now(), places })
  return places
}

function errorText(error: unknown) {
  if (!(error instanceof Error)) return "failed"
  const cause = error.cause
  const code = cause && typeof cause === "object" && "code" in cause ? String((cause as { code?: unknown }).code || "") : ""
  return `${error.message}${code ? ` ${code}` : ""}`.slice(0, 200)
}

function cityName(value: string | null) {
  return (value || "").split(",")[0]?.trim() || ""
}

async function searchPlaces(origin: GeoPoint, key: string): Promise<NearbyPlace[]> {
  const queries = ["auto repair", "tire shop", "window tint shop", "vinyl wrap shop", "car audio shop"]
  const pages = await Promise.all(queries.map((query) => searchPlaceQuery(origin, key, query)))
  return pages.flat()
}

async function searchPlaceQuery(origin: GeoPoint, key: string, query: string): Promise<NearbyPlace[]> {
  const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.googleMapsUri,places.location,places.nationalPhoneNumber",
    },
    body: JSON.stringify({
      textQuery: `${query} near ${origin.city}`,
      pageSize: 8,
      locationBias: {
        circle: { center: { latitude: origin.lat, longitude: origin.lon }, radius: 40234 },
      },
    }),
    signal: AbortSignal.timeout(20_000),
  })
  if (!response.ok) throw new Error(`Google Places returned ${response.status}`)
  const body = (await response.json()) as {
    places?: {
      id?: string
      displayName?: { text?: string }
      formattedAddress?: string
      googleMapsUri?: string
      nationalPhoneNumber?: string
      location?: { latitude?: number; longitude?: number }
    }[]
  }
  return (body.places ?? []).flatMap((place) => {
    const name = place.displayName?.text?.trim()
    const lat = place.location?.latitude
    const lon = place.location?.longitude
    if (!place.id || !name || lat == null || lon == null) return []
    const address = place.formattedAddress ?? null
    return [{
      id: place.id,
      name,
      lat,
      lon,
      city: origin.city || null,
      state: stateFromAddress(address) || origin.state,
      phone: place.nationalPhoneNumber ?? null,
      category: shopCategoryFromQuery(query, name),
      address,
      mapsUrl: place.googleMapsUri || mapLink(lat, lon, name),
      source: "google-places",
    }]
  })
}

function stateFromAddress(address: string | null) {
  const match = address?.match(/,\s*([A-Z]{2})\s+\d{5}/)
  return match?.[1] || ""
}

function shopCategoryFromQuery(query: string, name: string) {
  if (/tint/i.test(query) || /tint/i.test(name)) return "Tint"
  if (/wrap/i.test(query) || /wrap|vinyl/i.test(name)) return "Wrap"
  if (/audio/i.test(query) || /audio|stereo/i.test(name)) return "Audio"
  if (/tire/i.test(query) || /tire|wheel/i.test(name)) return "Wheels"
  return "Repair"
}
