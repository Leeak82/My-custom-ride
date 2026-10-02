import { Agent } from "undici"
import { circuitFailure, circuitOpen, circuitSuccess } from "@/lib/shops/breaker"
import { createBoundedCache } from "@/lib/shops/cache"
import type { GeoPoint, PostalCode } from "@/lib/shops/geo"
import { normalizePostal, normalizeState } from "@/lib/shops/geo"
import { pace } from "@/lib/shops/limit"

const ipv4 = new Agent({ connect: { family: 4 } })
const USER_AGENT = "MyCustomRide/1.0 (shop search; https://my-custom-ride.onrender.com)"
const TTL_MS = 24 * 60 * 60 * 1000
const MISS_TTL_MS = 60 * 60 * 1000
export const GEOCODE_TIMEOUT_MS = 4_000
const cache = createBoundedCache<GeoPoint | null>({
  max: 1_000,
  ttlMs: TTL_MS,
  missTtlMs: MISS_TTL_MS,
  isMiss: (geo) => !geo,
})

export async function geocodeZip(raw: string): Promise<GeoPoint | null> {
  const postal = normalizePostal(raw)
  if (!postal) return null
  const key = `${postal.country}:${postal.code}`
  const cached = cache.get(key)
  if (cached !== undefined) return cached
  const geo = postal.country === "CA" ? await geocodeCanada(postal) : await geocodeUs(postal.code)
  cache.set(key, geo)
  return geo
}

export async function reverseGeocode(lat: number, lon: number): Promise<GeoPoint | null> {
  const key = `rev:${lat.toFixed(2)},${lon.toFixed(2)}`
  const cached = cache.get(key)
  if (cached !== undefined) return cached
  const geo = await photonReverse(lat, lon)
  if (geo) cache.set(key, geo)
  return geo
}

async function geocodeUs(zip: string): Promise<GeoPoint | null> {
  const primary = await callProvider("zippopotam", () => zippopotam("us", zip))
  if (primary.ok && primary.value) return primary.value
  const fallback = await callProvider("nominatim", () => nominatim(zip, "us"))
  if (fallback.ok && fallback.value) return fallback.value
  if (!primary.ok && !fallback.ok) throw new Error("geocoder busy")
  return null
}

async function geocodeCanada(postal: PostalCode): Promise<GeoPoint | null> {
  const primary = await callProvider("nominatim", () => nominatim(postal.code, "ca"))
  if (primary.ok && primary.value) return primary.value
  const fallback = await callProvider("zippopotam", () => zippopotam("ca", postal.code.slice(0, 3)))
  if (fallback.ok && fallback.value) return fallback.value
  if (!primary.ok && !fallback.ok) throw new Error("geocoder busy")
  return null
}

async function callProvider<T>(name: string, run: () => Promise<T | null>): Promise<{ ok: true; value: T | null } | { ok: false }> {
  if (circuitOpen(name)) return { ok: false }
  try {
    const value = await run()
    circuitSuccess(name)
    return { ok: true, value }
  } catch {
    circuitFailure(name)
    return { ok: false }
  }
}

async function zippopotam(country: "us" | "ca", code: string): Promise<GeoPoint | null> {
  const response = await fetch(`https://api.zippopotam.us/${country}/${encodeURIComponent(code)}`, {
    headers: { Accept: "application/json", "User-Agent": USER_AGENT },
    dispatcher: ipv4,
    signal: AbortSignal.timeout(GEOCODE_TIMEOUT_MS),
  } as RequestInit)
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`ZIP lookup returned ${response.status}`)
  const body = (await response.json()) as {
    places?: { "place name"?: string; latitude?: string; longitude?: string; "state abbreviation"?: string; state?: string }[]
  }
  const place = body.places?.[0]
  const lat = Number(place?.latitude)
  const lon = Number(place?.longitude)
  const state = normalizeState(place?.["state abbreviation"] || place?.state)
  if (!place || !Number.isFinite(lat) || !Number.isFinite(lon) || !state) return null
  return { lat, lon, city: shortCity(place["place name"] || ""), state }
}

async function nominatim(postal: string, country: "us" | "ca"): Promise<GeoPoint | null> {
  const turn = await pace("nominatim", 1_100)
  if (turn === "busy") return null
  const url = `https://nominatim.openstreetmap.org/search?postalcode=${encodeURIComponent(postal)}&country=${country}&format=json&limit=1&addressdetails=1`
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": USER_AGENT },
    dispatcher: ipv4,
    signal: AbortSignal.timeout(GEOCODE_TIMEOUT_MS),
  } as RequestInit)
  if (response.status === 429) throw new Error("Nominatim returned 429")
  if (!response.ok) throw new Error(`Nominatim returned ${response.status}`)
  const body = (await response.json()) as {
    lat?: string
    lon?: string
    address?: { city?: string; town?: string; village?: string; state?: string; province?: string }
  }[]
  const place = body[0]
  const lat = Number(place?.lat)
  const lon = Number(place?.lon)
  const state = normalizeState(place?.address?.state || place?.address?.province)
  if (!place || !Number.isFinite(lat) || !Number.isFinite(lon) || !state) return null
  return { lat, lon, city: shortCity(place.address?.city || place.address?.town || place.address?.village || ""), state }
}

function shortCity(value: string) {
  const cut = value.split("(")[0].split("/")[0].split(",")[0].trim()
  return cut.length > 40 ? cut.slice(0, 40).trim() : cut
}

async function photonReverse(lat: number, lon: number): Promise<GeoPoint | null> {
  const url = `https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&lang=en`
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": USER_AGENT },
    dispatcher: ipv4,
    signal: AbortSignal.timeout(GEOCODE_TIMEOUT_MS),
  } as RequestInit)
  if (!response.ok) return null
  const body = (await response.json()) as {
    features?: { properties?: { city?: string; state?: string; name?: string } }[]
  }
  const props = body.features?.[0]?.properties
  if (!props) return null
  return {
    lat,
    lon,
    city: shortCity(props.city || props.name || ""),
    state: normalizeState(props.state),
  }
}
