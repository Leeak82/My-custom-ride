import { Agent } from "undici"
import { milesBetween, normalizeState, shopCategory, type GeoPoint } from "@/lib/shops/geo"
import type { NearbyPlace } from "@/lib/shops/overpass"
import { settleAll } from "@/lib/shops/pool"

const ipv4 = new Agent({ connect: { family: 4 } })
const USER_AGENT = "MyCustomRide/1.0 (shop search; https://my-custom-ride.onrender.com)"
const QUERIES = ["auto repair", "tire shop", "window tint", "vinyl wrap", "car audio", "body shop"]
const ALLOWED = new Set(["car_repair", "tyres", "car_parts", "motorcycle", "motorcycle_repair", "car_tuning"])

type PhotonFeature = {
  geometry?: { coordinates?: number[] }
  properties?: {
    name?: string
    city?: string
    state?: string
    street?: string
    housenumber?: string
    osm_id?: number
    osm_key?: string
    osm_value?: string
  }
}

export function parsePhoton(payload: unknown, origin: GeoPoint, maxMiles = 100): NearbyPlace[] {
  const features = (payload as { features?: PhotonFeature[] } | null)?.features ?? []
  const places: NearbyPlace[] = []
  for (const feature of features) {
    const props = feature.properties ?? {}
    const name = (props.name || "").replace(/\s+/g, " ").trim()
    const coords = feature.geometry?.coordinates
    const lon = coords?.[0]
    const lat = coords?.[1]
    if (!name || lat == null || lon == null) continue
    if (!props.osm_value || props.osm_value === "car" || !ALLOWED.has(props.osm_value)) continue
    if (milesBetween(origin, { lat, lon }) > maxMiles) continue
    const state = normalizeState(props.state)
    if (state && state !== origin.state) continue
    const street = [props.housenumber, props.street].filter(Boolean).join(" ")
    places.push({
      id: `photon-${props.osm_id ?? places.length}`,
      name,
      lat,
      lon,
      city: props.city || origin.city || null,
      state: state || origin.state,
      phone: null,
      category: shopCategory({ shop: props.osm_value, craft: props.osm_key === "craft" ? props.osm_value : undefined }, name),
      address: street || null,
    })
  }
  return places
}

export async function searchPhoton(origin: GeoPoint, maxMiles = 100): Promise<NearbyPlace[]> {
  const pages = await settleAll(QUERIES.map((query) => searchPhotonQuery(origin, query, maxMiles)))
  return pages.flat()
}

async function searchPhotonQuery(origin: GeoPoint, query: string, maxMiles: number): Promise<NearbyPlace[]> {
  const url = new URL("https://photon.komoot.io/api/")
  url.searchParams.set("q", query)
  url.searchParams.set("lat", String(origin.lat))
  url.searchParams.set("lon", String(origin.lon))
  url.searchParams.set("limit", "12")
  url.searchParams.set("lang", "en")
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": USER_AGENT },
    dispatcher: ipv4,
    signal: AbortSignal.timeout(8_000),
  } as RequestInit)
  if (!response.ok) throw new Error(`Photon returned ${response.status}`)
  return parsePhoton(await response.json(), origin, maxMiles)
}
