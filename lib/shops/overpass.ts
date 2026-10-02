import { Agent } from "undici"
import { milesToMeters, shopCategory, type GeoPoint } from "@/lib/shops/geo"
import { pace } from "@/lib/shops/limit"

const ipv4 = new Agent({ connect: { family: 4 } })

export type NearbyPlace = {
  id: string
  name: string
  lat: number
  lon: number
  city: string | null
  state: string | null
  phone: string | null
  category: string
  address: string | null
  mapsUrl?: string | null
  source?: "overpass" | "google-places"
}

type OsmElement = {
  type?: string
  id?: number
  lat?: number
  lon?: number
  center?: { lat?: number; lon?: number }
  tags?: Record<string, string>
}

const USER_AGENT = "MyCustomRide/1.0 (shop search; https://my-custom-ride.onrender.com)"
const ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.openstreetmap.fr/api/interpreter",
]

export function overpassQuery(origin: GeoPoint, miles = 25) {
  const around = `around:${milesToMeters(miles)},${origin.lat},${origin.lon}`
  const clauses = [
    `node["shop"="car_repair"](${around})`,
    `node["shop"="tyres"](${around})`,
    `node["shop"="car_parts"](${around})`,
    `node["shop"="motorcycle"](${around})`,
    `node["shop"="motorcycle_repair"](${around})`,
    `node["craft"="car_tuning"](${around})`,
    `way["shop"="car_repair"](${around})`,
    `way["shop"="tyres"](${around})`,
    `way["shop"="car_parts"](${around})`,
    `way["shop"="motorcycle"](${around})`,
    `way["craft"="car_tuning"](${around})`,
  ]
  return `[out:json][timeout:25];(${clauses.join(";")};);out center tags;`
}

export function parseOverpass(payload: unknown): NearbyPlace[] {
  const elements = (payload as { elements?: OsmElement[] } | null)?.elements ?? []
  const places: NearbyPlace[] = []
  for (const element of elements) {
    const tags = element.tags ?? {}
    const name = (tags.name || "").replace(/\s+/g, " ").trim()
    if (!name || tags.shop === "car") continue
    const lat = element.lat ?? element.center?.lat
    const lon = element.lon ?? element.center?.lon
    if (lat == null || lon == null) continue
    const city = (tags["addr:city"] || "").trim() || null
    const state = (tags["addr:state"] || "").trim() || null
    const phone = (tags.phone || tags["contact:phone"] || "").trim() || null
    const street = [tags["addr:housenumber"], tags["addr:street"]].filter(Boolean).join(" ")
    places.push({
      id: `osm-${element.type || "n"}-${element.id ?? places.length}`,
      name,
      lat,
      lon,
      city,
      state,
      phone,
      category: shopCategory(tags, name),
      address: street || null,
    })
  }
  return places
}

export async function searchOverpass(origin: GeoPoint, miles = 25): Promise<NearbyPlace[]> {
  const body = new URLSearchParams({ data: overpassQuery(origin, miles) })
  let last: unknown = new Error("Overpass failed")
  for (const endpoint of ENDPOINTS) {
    const turn = await pace("overpass", 1_200)
    if (turn === "busy") break
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": USER_AGENT,
        },
        body,
        dispatcher: ipv4,
        signal: AbortSignal.timeout(12_000),
      } as RequestInit)
      if (response.status === 403 || response.status === 429 || response.status === 504 || response.status >= 500) {
        last = new Error(`Overpass returned ${response.status}`)
        continue
      }
      if (!response.ok) throw new Error(`Overpass returned ${response.status}`)
      return parseOverpass(await response.json())
    } catch (error) {
      last = error
    }
  }
  throw last instanceof Error ? last : new Error("Overpass failed")
}
