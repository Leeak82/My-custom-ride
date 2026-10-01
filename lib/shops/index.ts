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

const QUERIES: Record<string, string[]> = {
  wrap: ["vinyl wrap shop"],
  tint: ["window tint shop"],
  wheels: ["wheel and tire shop"],
  interior: ["auto upholstery shop"],
  upholstery: ["auto upholstery shop", "automotive upholstery"],
  motorcycle: ["motorcycle dealer", "motorcycle custom shop"],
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
  const allPartners = await listPartnerShops()
  const kind = input.kind && QUERIES[input.kind] ? input.kind : "wheels"
  const partners =
    kind === "motorcycle" || kind === "upholstery"
      ? allPartners.filter((shop) => shop.kinds.includes(kind))
      : allPartners
  const zip = input.zip?.trim() ?? ""
  const key = process.env.GOOGLE_PLACES_API_KEY
  if (!key) {
    return {
      shops: partners,
      source: "partners",
      note:
        kind === "motorcycle"
          ? "No partner shop is tagged as a motorcycle dealer or custom shop. GOOGLE_PLACES_API_KEY is not set, so none are searched. No businesses are invented."
          : kind === "upholstery"
            ? "No partner shop is tagged as an upholstery shop. GOOGLE_PLACES_API_KEY is not set, so none are searched. No businesses are invented."
            : zip
            ? "GOOGLE_PLACES_API_KEY is not set, so this list is partner shops only. No other businesses are shown."
            : "Partner shops only. Add a ZIP and GOOGLE_PLACES_API_KEY to search nearby shops.",
    }
  }
  if (!/^\d{5}(-\d{4})?$/.test(zip)) {
    return {
      shops: partners,
      source: "partners",
      note:
        kind === "motorcycle"
          ? "Add a 5-digit ZIP to search for a motorcycle dealer and a motorcycle custom shop. No partner motorcycle shop is seeded."
          : kind === "upholstery"
            ? "Add a 5-digit ZIP to search for an auto upholstery shop. No partner upholstery shop is seeded."
            : "Add a 5-digit ZIP to search Google Places. Partner shops are listed without a location search.",
    }
  }
  const places = await searchPlaces({ zip, kind, key })
  return {
    shops: mergeShops(partners, places),
    source: "partners+places",
    note:
      kind === "motorcycle"
        ? "Partner motorcycle shops are listed first. The rest are Google Places results for a motorcycle dealer and a motorcycle custom shop in this ZIP."
        : kind === "upholstery"
          ? "Partner upholstery shops are listed first. The rest are Google Places results for an auto upholstery shop in this ZIP."
          : "Partner shops are listed first. The rest are Google Places results for this ZIP.",
  }
}

async function searchPlaces(input: { zip: string; kind: string; key: string }): Promise<ShopHit[]> {
  const queries = QUERIES[input.kind] ?? QUERIES.wheels
  const pages = await Promise.all(queries.map((query) => searchPlaceQuery({ ...input, query })))
  return mergeShops([], pages.flat())
}

async function searchPlaceQuery(input: { zip: string; kind: string; key: string; query: string }): Promise<ShopHit[]> {
  const textQuery = `${input.query} ${input.zip}`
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
