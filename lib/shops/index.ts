import { prisma } from "@/lib/db"
import { ensureReady } from "@/lib/bootstrap"

export type ShopHit = {
  id: string
  name: string
  address: string | null
  city: string | null
  zip: string | null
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
  calipers: ["brake shop"],
  underglow: ["underglow install", "car LED lighting shop"],
  audio: ["car audio shop"],
}

export async function listPartnerShops(): Promise<ShopHit[]> {
  await ensureReady()
  const rows = await prisma.shop.findMany({ where: { active: true }, orderBy: { name: "asc" } })
  return rows.map((shop) => ({
    id: shop.slug,
    name: shop.name,
    address: null,
    city: shop.city,
    zip: shop.zip || null,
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
  const tagged = kind === "motorcycle" || kind === "upholstery" || kind === "calipers" || kind === "underglow" || kind === "audio"
  const partners = tagged ? allPartners.filter((shop) => shop.kinds.includes(kind)) : allPartners
  const zip = input.zip?.trim() ?? ""
  const zipCode = zip.slice(0, 5)
  if (/^\d{5}$/.test(zipCode)) {
    partners.sort((a, b) => Number(b.zip === zipCode) - Number(a.zip === zipCode))
  }
  const key = process.env.GOOGLE_PLACES_API_KEY
  if (!key) {
    return {
      shops: partners,
      source: "partners",
      note: shopNote(kind, "no-key", zip),
    }
  }
  if (!/^\d{5}(-\d{4})?$/.test(zip)) {
    return {
      shops: partners,
      source: "partners",
      note: shopNote(kind, "bad-zip", zip),
    }
  }
  const places = await searchPlaces({ zip, kind, key })
  return {
    shops: mergeShops(partners, places),
    source: "partners+places",
    note: shopNote(kind, "places", zip),
  }
}

const SHOP_JOB: Record<string, string> = {
  motorcycle: "motorcycle",
  upholstery: "upholstery",
  calipers: "brake",
  underglow: "underglow",
  audio: "car audio",
}

function shopJob(kind: string) {
  return SHOP_JOB[kind] ?? ""
}

function shopNote(kind: string, situation: "no-key" | "bad-zip" | "places", zip: string) {
  const job = shopJob(kind)
  if (situation === "no-key" && job) {
    return `No ${job} shops are listed yet. Request a quote and we will help you find one.`
  }
  if (situation === "no-key") {
    return zip
      ? "These are shops we work with. A search near you is not available right now."
      : "These are shops we work with. Enter a ZIP to look nearby."
  }
  if (situation === "bad-zip") {
    return job
      ? `Enter a 5-digit ZIP to find ${job} shops near you.`
      : "Enter a 5-digit ZIP to find shops near you."
  }
  return job
    ? `Shops we work with are listed first, then other ${job} shops near this ZIP.`
    : "Shops we work with are listed first, then other shops near this ZIP."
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
      zip: null,
      kinds: [input.kind],
      partner: false,
      source: "google-places" as const,
      mapsUrl: place.googleMapsUri ?? null,
    }))
}
