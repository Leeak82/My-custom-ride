import type { GeoPoint } from "@/lib/shops/geo"
import { normalizeState } from "@/lib/shops/geo"

const USER_AGENT = "MyCustomRide/1.0 (shop search; https://my-custom-ride.onrender.com)"
const cache = new Map<string, { at: number; geo: GeoPoint | null }>()
const TTL_MS = 24 * 60 * 60 * 1000

export async function geocodeZip(zip: string): Promise<GeoPoint | null> {
  const code = zip.trim().slice(0, 5)
  if (!/^\d{5}$/.test(code)) return null
  const cached = cache.get(code)
  if (cached && Date.now() - cached.at < TTL_MS) return cached.geo
  const geo = (await zippopotam(code)) || (await nominatim(code))
  cache.set(code, { at: Date.now(), geo })
  return geo
}

async function zippopotam(zip: string): Promise<GeoPoint | null> {
  const response = await fetch(`https://api.zippopotam.us/us/${zip}`, {
    headers: { Accept: "application/json", "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(8_000),
  })
  if (!response.ok) return null
  const body = (await response.json()) as {
    places?: { "place name"?: string; latitude?: string; longitude?: string; "state abbreviation"?: string }[]
  }
  const place = body.places?.[0]
  const lat = Number(place?.latitude)
  const lon = Number(place?.longitude)
  const state = normalizeState(place?.["state abbreviation"])
  if (!place || !Number.isFinite(lat) || !Number.isFinite(lon) || !state) return null
  return { lat, lon, city: place["place name"] || "", state }
}

async function nominatim(zip: string): Promise<GeoPoint | null> {
  const url = `https://nominatim.openstreetmap.org/search?postalcode=${zip}&country=us&format=json&limit=1&addressdetails=1`
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(8_000),
  })
  if (!response.ok) return null
  const body = (await response.json()) as { lat?: string; lon?: string; address?: { city?: string; town?: string; state?: string } }[]
  const place = body[0]
  const lat = Number(place?.lat)
  const lon = Number(place?.lon)
  const state = normalizeState(place?.address?.state)
  if (!place || !Number.isFinite(lat) || !Number.isFinite(lon) || !state) return null
  return { lat, lon, city: place.address?.city || place.address?.town || "", state }
}
