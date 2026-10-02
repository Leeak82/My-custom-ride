import { readEnv } from "@/lib/ai/providers"
import { ensureReady } from "@/lib/bootstrap"
import { prisma } from "@/lib/db"
import { geocodeZip, reverseGeocode } from "@/lib/shops/geocode"
import { mapLink, milesBetween, milesToMeters, normalizePostal, type GeoPoint } from "@/lib/shops/geo"
import { searchPhoton } from "@/lib/shops/photon"
import { searchOverpass, type NearbyPlace } from "@/lib/shops/overpass"
import { assembleNearby, isDemoShop } from "@/lib/shops/rank"
import type { ShopHit } from "@/lib/shops/types"

export type { ShopHit } from "@/lib/shops/types"
export { isDemoShop } from "@/lib/shops/rank"

const nearbyCache = new Map<string, { at: number; places: NearbyPlace[] }>()
const inflight = new Map<string, Promise<NearbyPlace[]>>()
const NEARBY_TTL_MS = 6 * 60 * 60 * 1000

export const SHOP_EMPTY_NOTE = "No shops within 100 miles yet."
export const SHOP_ZIP_NOTE = "Enter a ZIP or postal code."
export const SHOP_MISSING_NOTE = "That ZIP was not found. Try another, or use your location."

export function emptyShopNote(miles: number, city?: string | null) {
  return city ? `No shops within ${miles} miles of ${city} yet.` : `No shops within ${miles} miles yet.`
}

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
  input: { zip?: string | null; kind?: string | null; lat?: number | null; lon?: number | null },
  hooks?: {
    geocode?: (zip: string) => Promise<GeoPoint | null>
    reverse?: (lat: number, lon: number) => Promise<GeoPoint | null>
    nearby?: (origin: GeoPoint, miles: number) => Promise<NearbyPlace[]>
  },
): Promise<{
  shops: ShopHit[]
  source: "nearby"
  note: string
  place: { city: string; state: string } | null
  radiusMiles: number | null
}> {
  const kind = input.kind?.trim() || "wheels"
  const located = await resolveOrigin(input, hooks)
  if (!located.ok) return { shops: [], source: "nearby", note: located.note, place: null, radiusMiles: null }
  const origin = located.origin
  const partners = await locatedPartners(origin, hooks?.geocode)
  const load = async (miles: number) => {
    try {
      return hooks?.nearby ? await hooks.nearby(origin, miles) : await cachedNearby(origin, miles)
    } catch (error) {
      console.error(JSON.stringify({ event: "shop_search_failed", message: errorText(error) }))
      return [] as NearbyPlace[]
    }
  }
  let pool = await load(25)
  let shops = assembleNearby({ origin, kind, partners, places: pool, maxMiles: 25 })
  if (!shops.length) {
    const wider = await load(100)
    if (wider.length) pool = wider
    shops = assembleNearby({ origin, kind, partners, places: pool, maxMiles: 25 })
  }
  if (shops.length) return packed(origin, shops, 25)
  shops = assembleNearby({ origin, kind, partners, places: pool, maxMiles: 50 })
  if (shops.length) return packed(origin, shops, 50)
  shops = assembleNearby({ origin, kind, partners, places: pool, maxMiles: 100 })
  if (shops.length) return packed(origin, shops, 100)
  return {
    shops: [],
    source: "nearby",
    note: emptyShopNote(100, origin.city),
    place: origin.city ? { city: origin.city, state: origin.state } : null,
    radiusMiles: 100,
  }
}

function packed(origin: GeoPoint, shops: ShopHit[], radiusMiles: number) {
  const where = origin.city || "you"
  return {
    shops,
    source: "nearby" as const,
    note: `Within ${radiusMiles} miles of ${where}.`,
    place: origin.city ? { city: origin.city, state: origin.state } : null,
    radiusMiles,
  }
}

async function resolveOrigin(
  input: { zip?: string | null; lat?: number | null; lon?: number | null },
  hooks?: {
    geocode?: (zip: string) => Promise<GeoPoint | null>
    reverse?: (lat: number, lon: number) => Promise<GeoPoint | null>
  },
): Promise<{ ok: true; origin: GeoPoint } | { ok: false; note: string }> {
  const lat = input.lat == null ? Number.NaN : Number(input.lat)
  const lon = input.lon == null ? Number.NaN : Number(input.lon)
  if (Number.isFinite(lat) && Number.isFinite(lon)) {
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return { ok: false, note: SHOP_ZIP_NOTE }
    const reverse = hooks?.reverse ?? (process.env.VITEST ? async () => null : reverseGeocode)
    const named = await reverse(lat, lon).catch(() => null)
    return { ok: true, origin: named ?? { lat, lon, city: "", state: "" } }
  }
  const postal = normalizePostal(input.zip)
  if (!postal) return { ok: false, note: SHOP_ZIP_NOTE }
  const geocode = hooks?.geocode ?? (process.env.VITEST ? async () => null : geocodeZip)
  try {
    const origin = await geocode(postal.code)
    if (!origin) return { ok: false, note: SHOP_MISSING_NOTE }
    return { ok: true, origin }
  } catch (error) {
    console.error(JSON.stringify({ event: "geocode_failed", message: errorText(error) }))
    return { ok: false, note: "Shop search is busy. Try again in a moment." }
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

async function cachedNearby(origin: GeoPoint, miles: number) {
  const key = `${origin.lat.toFixed(2)},${origin.lon.toFixed(2)},${miles}`
  const cached = nearbyCache.get(key)
  if (cached && Date.now() - cached.at < NEARBY_TTL_MS) return cached.places
  const pending = inflight.get(key)
  if (pending) return pending
  const promise = fetchNearby(origin, miles)
    .then((places) => {
      if (places.length || miles === 25) nearbyCache.set(key, { at: Date.now(), places })
      return places
    })
    .finally(() => inflight.delete(key))
  inflight.set(key, promise)
  return promise
}

async function fetchNearby(origin: GeoPoint, miles: number) {
  const keyPresent = readEnv("GOOGLE_PLACES_API_KEY")
  if (keyPresent) {
    try {
      const places = await searchPlaces(origin, keyPresent, miles)
      if (places.length) return places
    } catch (error) {
      console.error(JSON.stringify({ event: "places_failed", message: errorText(error) }))
    }
  }
  try {
    const places = await searchOverpass(origin, miles)
    if (places.length) return places
  } catch (error) {
    console.error(JSON.stringify({ event: "overpass_failed", message: errorText(error) }))
    return photonPlaces(origin)
  }
  if (miles >= 100) return photonPlaces(origin)
  return []
}

async function photonPlaces(origin: GeoPoint) {
  try {
    return await searchPhoton(origin, 100)
  } catch (error) {
    console.error(JSON.stringify({ event: "photon_failed", message: errorText(error) }))
    return []
  }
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

async function searchPlaces(origin: GeoPoint, key: string, miles: number): Promise<NearbyPlace[]> {
  const queries = ["auto repair", "tire shop", "window tint shop", "vinyl wrap shop", "car audio shop"]
  const pages = await Promise.all(queries.map((query) => searchPlaceQuery(origin, key, query, miles)))
  return pages.flat()
}

async function searchPlaceQuery(origin: GeoPoint, key: string, query: string, miles: number): Promise<NearbyPlace[]> {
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
        circle: { center: { latitude: origin.lat, longitude: origin.lon }, radius: milesToMeters(miles) },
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
