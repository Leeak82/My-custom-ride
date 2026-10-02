export type ShopHit = {
  id: string
  name: string
  address: string | null
  city: string | null
  zip: string | null
  state?: string | null
  kinds: string[]
  partner: boolean
  source: "partner" | "google-places" | "overpass"
  mapsUrl: string | null
  phone?: string | null
  category?: string | null
  distanceMiles?: number | null
  lat?: number | null
  lon?: number | null
  demo?: boolean
}
