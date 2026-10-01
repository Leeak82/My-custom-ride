import { prisma } from "@/lib/db"
import { ensureReady } from "@/lib/bootstrap"

export type ShopHit = {
  id: string
  name: string
  address: string | null
  city: string | null
  kinds: string[]
  partner: boolean
  source: "partner" | "google-places"
  mapsUrl: string | null
}

const QUERIES: Record<string, string> = {
  wrap: "vinyl wrap shop",
  tint: "window tint shop",
  wheels: "wheel and tire shop",
  interior: "auto upholstery shop",
}

export async function listPartnerShops(): Promise<ShopHit[]> {
  await ensureReady()
  const rows = await prisma.shop.findMany({ where: { active: true }, orderBy: { name: "asc" } })
  return rows.map((shop) => ({
    id: shop.slug,
    name: shop.name,
    address: null,
    city: shop.city,
    kinds: shop.categories.split(",").map((item) => item.trim()).filter(Boolean),
    partner: true,
    source: "partner" as const,
    mapsUrl: null,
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

export async function findShops(input: { zip?: string | null; kind?: string | null }): Promise<{
  shops: ShopHit[]
  source: "partners" | "partners+places"
  note: string
}> {
  const partners = await listPartnerShops()
  const kind = input.kind && QUERIES[input.kind] ? input.kind : "wheels"
  const zip = input.zip?.trim() ?? ""
  const key = process.env.GOOGLE_PLACES_API_KEY
  if (!key) {
    return {
      shops: partners,
      source: "partners",
      note: zip
        ? "GOOGLE_PLACES_API_KEY is not set, so this list is partner shops only. No other businesses are shown."
        : "Partner shops only. Add a ZIP and GOOGLE_PLACES_API_KEY to search nearby shops.",
    }
  }
  if (!/^\d{5}(-\d{4})?$/.test(zip)) {
    return {
      shops: partners,
      source: "partners",
      note: "Add a 5-digit ZIP to search Google Places. Partner shops are listed without a location search.",
    }
  }
  const places = await searchPlaces({ zip, kind, key })
  return {
    shops: mergeShops(partners, places),
    source: "partners+places",
    note: "Partner shops are listed first. The rest are Google Places results for this ZIP.",
  }
}

async function searchPlaces(input: { zip: string; kind: string; key: string }): Promise<ShopHit[]> {
  const textQuery = `${QUERIES[input.kind]} ${input.zip}`
  const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": input.key,
      "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.googleMapsUri",
    },
    body: JSON.stringify({ textQuery, pageSize: 8 }),
  })
  if (!response.ok) throw new Error(`Google Places returned ${response.status}`)
  const body = (await response.json()) as {
    places?: { id?: string; displayName?: { text?: string }; formattedAddress?: string; googleMapsUri?: string }[]
  }
  return (body.places ?? [])
    .filter((place) => place.id && place.displayName?.text)
    .map((place) => ({
      id: place.id as string,
      name: place.displayName?.text as string,
      address: place.formattedAddress ?? null,
      city: null,
      kinds: [input.kind],
      partner: false,
      source: "google-places" as const,
      mapsUrl: place.googleMapsUri ?? null,
    }))
}
