import { afterAll, describe, expect, it } from "vitest"
import { prisma } from "@/lib/db"
import { routeLead } from "@/lib/lead-route"
import { milesBetween, normalizePostal, sameState, shopCategory } from "@/lib/shops/geo"
import { findShops, rememberShopPoint, SHOP_MISSING_NOTE, SHOP_ZIP_NOTE } from "@/lib/shops"
import { assembleNearby, isDemoShop } from "@/lib/shops/rank"
import { parseOverpass } from "@/lib/shops/overpass"
import { parsePhoton } from "@/lib/shops/photon"
import type { ShopHit } from "@/lib/shops/types"

const DENVER = { lat: 39.7392, lon: -104.9903, city: "Denver", state: "CO" }
const AUSTIN = { lat: 30.2672, lon: -97.7431, city: "Austin", state: "TX" }
const SLUG = "harbor-nearby"

function geocode(zip: string) {
  if (zip === "80202") return Promise.resolve({ ...DENVER })
  return Promise.resolve(null)
}

describe("nearby shops", () => {
  afterAll(async () => {
    await prisma.shop.deleteMany({ where: { OR: [{ slug: SLUG }, { slug: { startsWith: "review-shop-" } }] } })
  })

  it("keeps Denver and Austin far apart and reads a shop category", () => {
    expect(milesBetween(DENVER, AUSTIN)).toBeGreaterThan(25)
    expect(sameState("Colorado", "CO")).toBe(true)
    expect(sameState("Ontario", "ON")).toBe(true)
    expect(sameState("TX", "CO")).toBe(false)
    expect(normalizePostal("10001-1234")).toEqual({ country: "US", code: "10001" })
    expect(normalizePostal("m5v2t6")).toEqual({ country: "CA", code: "M5V 2T6" })
    expect(normalizePostal("abc")).toBeNull()
    expect(normalizePostal("1234")).toBeNull()
    expect(shopCategory({ shop: "tyres" }, "S & S Tire")).toBe("Wheels")
    expect(shopCategory({ shop: "car" }, "Dealer")).toBe("Repair")
    expect(isDemoShop({ slug: "northline", demo: false })).toBe(true)
    expect(isDemoShop({ slug: "harbor-tint", demo: false, notifyEmail: "harbor@example.com" } as { slug: string; demo: boolean })).toBe(false)
  })

  it("drops unnamed dealers and keeps a named repair shop", () => {
    const places = parseOverpass({
      elements: [
        { type: "node", id: 1, lat: 39.7428, lon: -104.9831, tags: { shop: "car", name: "City Motors" } },
        { type: "node", id: 2, lat: 39.7428, lon: -104.9831, tags: { shop: "car_repair" } },
        { type: "node", id: 3, lat: 39.7528, lon: -104.9931, tags: { shop: "car_repair", name: "Paulson's Auto Repair", "addr:city": "Denver", "addr:state": "CO", phone: "+1-303-555-0100" } },
      ],
    })
    expect(places.map((place) => place.name)).toEqual(["Paulson's Auto Repair"])
    expect(places[0]?.category).toBe("Repair")
    expect(places[0]?.city).toBe("Denver")
    const photon = parsePhoton({
      features: [
        { geometry: { coordinates: [-104.9831, 39.7518] }, properties: { name: "Paulson's Auto Repair", city: "Denver", state: "Colorado", osm_id: 9, osm_key: "shop", osm_value: "car_repair" } },
        { geometry: { coordinates: [-97.74, 30.27] }, properties: { name: "Austin Motors", city: "Austin", state: "Texas", osm_id: 10, osm_key: "shop", osm_value: "car_repair" } },
        { geometry: { coordinates: [-104.9831, 39.7528] }, properties: { name: "City Motors", city: "Denver", state: "CO", osm_id: 11, osm_key: "shop", osm_value: "car" } },
      ],
    }, DENVER)
    expect(photon.map((place) => place.name)).toEqual(["Paulson's Auto Repair"])
    expect(photon[0]?.state).toBe("CO")
  })

  it("ranks a nearby partner first and hides out-of-state and demo shops", () => {
    const partner: ShopHit = {
      id: "harbor",
      name: "Harbor Tint",
      address: null,
      city: "Denver",
      zip: "80203",
      kinds: ["tint"],
      partner: true,
      source: "partner",
      mapsUrl: null,
      lat: DENVER.lat,
      lon: DENVER.lon,
      state: "CO",
      demo: false,
    }
    const demo: ShopHit = { ...partner, id: "northline", name: "Northline Tint & Wrap", demo: true, zip: "80202" }
    const austinPartner: ShopHit = { ...partner, id: "austin-wrap", name: "Austin Wrap", city: "Austin", state: "TX", lat: AUSTIN.lat, lon: AUSTIN.lon, zip: "78701" }
    const ranked = assembleNearby({
      origin: DENVER,
      kind: "wheels",
      partners: [demo, austinPartner, partner],
      places: [
        { id: "tire", name: "S & S Tire", lat: 39.7828, lon: -104.9931, city: "Denver", state: "CO", phone: null, category: "Wheels", address: null },
        { id: "parts", name: "NAPA", lat: 39.7528, lon: -104.9831, city: "Denver", state: "CO", phone: null, category: "Parts", address: null },
        { id: "repair", name: "Paulson's Auto Repair", lat: 39.7628, lon: -104.9831, city: "Denver", state: "CO", phone: null, category: "Repair", address: null },
        { id: "tx", name: "Lone Star Tint", lat: 39.7428, lon: -104.9831, city: "Austin", state: "TX", phone: null, category: "Tint", address: null },
        { id: "far", name: "Far Repair", lat: 40.2928, lon: -104.9831, city: "Denver", state: "CO", phone: null, category: "Repair", address: null },
      ],
    })
    expect(ranked.map((shop) => shop.name)).toEqual(["Harbor Tint", "NAPA", "Paulson's Auto Repair", "S & S Tire"])
    expect(ranked[0]?.partner).toBe(true)
    expect(ranked[0]?.distanceMiles).toBeLessThan(1)
    expect(ranked.every((shop) => (shop.distanceMiles ?? 99) <= 25)).toBe(true)
    expect(ranked.every((shop) => shop.state === "CO")).toBe(true)
    expect(ranked[1]?.mapsUrl).toContain("google.com/maps")
  })

  it("returns Denver shops for 80202 and never the Austin demo shop", async () => {
    await prisma.shop.upsert({
      where: { slug: SLUG },
      update: { demo: false, active: true, zip: "80202", city: "Denver, CO" },
      create: {
        slug: SLUG,
        name: "Harbor Tint",
        city: "Denver, CO",
        zip: "80202",
        accent: "#111111",
        tagline: "Real shop",
        categories: "tint,wrap",
        notifyEmail: "harbor@example.com",
        active: true,
        demo: false,
      },
    })
    const found = await findShops(
      { zip: "80202", kind: "wheels" },
      {
        geocode,
        nearby: async () => [
          { id: "tire", name: "S & S Tire", lat: 39.7528, lon: -104.9831, city: "Denver", state: "CO", phone: "+1-303-555-0199", category: "Wheels", address: "1 Main" },
        ],
      },
    )
    expect(found.place).toEqual({ city: "Denver", state: "CO" })
    expect(found.note).toContain("Denver")
    expect(found.note.toLowerCase()).not.toContain("not available")
    expect(found.shops.map((shop) => shop.name)).toEqual(["Harbor Tint", "S & S Tire"])
    expect(found.shops[0]?.partner).toBe(true)
    expect(found.shops.some((shop) => /northline/i.test(shop.name) || /austin/i.test(shop.city || ""))).toBe(false)

    const empty = await findShops({ zip: "80202", kind: "wheels" }, { geocode, nearby: async () => [] })
    const names = empty.shops.map((shop) => shop.name)
    expect(names).toContain("Harbor Tint")
    expect(names).not.toContain("Northline Tint & Wrap")
    expect(empty.note.toLowerCase()).not.toContain("not available")

    await prisma.shop.delete({ where: { slug: SLUG } })
    const none = await findShops({ zip: "80202", kind: "audio" }, { geocode, nearby: async () => [] })
    expect(none.shops).toEqual([])
    expect(none.note).toBe("No shops within 100 miles of Denver yet.")
    expect(none.radiusMiles).toBe(100)
  })

  it("widens the radius when the closest shop is farther than 25 miles", async () => {
    const calls: number[] = []
    const missoula = { lat: 46.8721, lon: -113.994, city: "Missoula", state: "MT" }
    const widened = await findShops(
      { zip: "59801", kind: "wheels" },
      {
        geocode: async (zip) => (zip === "59801" ? missoula : null),
        nearby: async (_origin, miles) => {
          calls.push(miles)
          if (miles < 100) return []
          return [{ id: "valley", name: "Valley Repair", lat: 47.45, lon: -113.994, city: "Kalispell", state: "MT", phone: null, category: "Repair", address: null }]
        },
      },
    )
    expect(calls).toEqual([25, 100])
    expect(widened.radiusMiles).toBe(50)
    expect(widened.shops.map((shop) => shop.name)).toEqual(["Valley Repair"])
    expect(widened.note).toContain("50 miles")
    const onlyFar = await findShops(
      { zip: "59801", kind: "wheels" },
      {
        geocode: async (zip) => (zip === "59801" ? missoula : null),
        nearby: async (_origin, miles) => (miles < 100 ? [] : [{ id: "far", name: "Highline Repair", lat: 48.05, lon: -113.994, city: "Kalispell", state: "MT", phone: null, category: "Repair", address: null }]),
      },
    )
    expect(onlyFar.radiusMiles).toBe(100)
    expect(onlyFar.shops[0]?.name).toBe("Highline Repair")
  })

  it("rejects an invalid ZIP and a location that is not a code", async () => {
    const invalid = await findShops({ zip: "nope" })
    expect(invalid.shops).toEqual([])
    expect(invalid.note).toBe(SHOP_ZIP_NOTE)
    const missing = await findShops({ zip: "00000" }, { geocode: async () => null })
    expect(missing.note).toBe(SHOP_MISSING_NOTE)
    const canada = await findShops(
      { zip: "M5V 2T6", kind: "wheels" },
      {
        geocode: async (zip) => (zip.startsWith("M5V") ? { lat: 43.6426, lon: -79.3871, city: "Toronto", state: "ON" } : null),
        nearby: async () => [{ id: "king", name: "King Auto", lat: 43.65, lon: -79.38, city: "Toronto", state: "Ontario", phone: null, category: "Repair", address: null }],
      },
    )
    expect(canada.place).toEqual({ city: "Toronto", state: "ON" })
    expect(canada.shops.map((shop) => shop.name)).toEqual(["King Auto"])
    expect(canada.note).toContain("Toronto")
  })

  it("sends a quote only to a real shop", async () => {
    await prisma.shop.upsert({
      where: { slug: SLUG },
      update: { demo: false, active: true },
      create: {
        slug: SLUG,
        name: "Harbor Tint",
        city: "Denver, CO",
        zip: "80202",
        accent: "#111111",
        tagline: "Real shop",
        categories: "tint",
        notifyEmail: "harbor@example.com",
        active: true,
        demo: false,
      },
    })
    const previous = process.env.RESEND_API_KEY
    delete process.env.RESEND_API_KEY
    const real = await routeLead({
      shopSlug: SLUG,
      category: "tint",
      zip: "80202",
      name: "Ada",
      email: "ada@example.com",
      phone: "",
      car: "Civic",
      summary: "tint",
    })
    expect(real.shopSlug).toBe(SLUG)
    expect(real.notice).toContain("Harbor Tint")
    const demo = await routeLead({
      shopSlug: "northline",
      category: "tint",
      zip: "80202",
      name: "Ada",
      email: "ada@example.com",
      phone: "",
      car: "Civic",
      summary: "tint",
    })
    expect(demo.shopSlug).toBeNull()
    expect(demo.notice).not.toContain("Northline")
    if (previous) process.env.RESEND_API_KEY = previous
  })

  it("uses a saved partner point and limits live geocodes", async () => {
    await saveShop("review-shop-stored", "99999", DENVER.lat, DENVER.lon)
    await saveShop("review-shop-hook", "44444")
    let storedLookups = 0
    const found = await findShops(
      { zip: "80202", kind: "wheels" },
      {
        geocode: async (zip) => {
          if (zip === "99999") storedLookups += 1
          if (zip === "80202" || zip === "44444") return { ...DENVER }
          return null
        },
        nearby: async () => [],
      },
    )
    expect(storedLookups).toBe(0)
    expect(found.shops.some((shop) => shop.id === "review-shop-stored")).toBe(true)
    const hooked = await prisma.shop.findUnique({ where: { slug: "review-shop-hook" } })
    expect(hooked?.lat).toBeNull()

    await saveShop("review-shop-save", "33333")
    await rememberShopPoint("review-shop-save", 39.7928, -104.9331)
    const saved = await prisma.shop.findUnique({ where: { slug: "review-shop-save" } })
    expect(saved?.lat).toBeCloseTo(39.7928)
    expect(saved?.lon).toBeCloseTo(-104.9331)

    const slugs = Array.from({ length: 6 }, (_, index) => `review-shop-pool-${index}`)
    for (const [index, slug] of slugs.entries()) await saveShop(slug, `1111${index}`)
    let current = 0
    let peak = 0
    const pooled = await findShops(
      { zip: "80202", kind: "wheels" },
      {
        geocode: async (zip) => {
          if (zip === "80202") return { ...DENVER }
          if (!zip.startsWith("1111")) return null
          current += 1
          peak = Math.max(peak, current)
          await new Promise((resolve) => setTimeout(resolve, 40))
          current -= 1
          return { lat: 39.7928, lon: -104.9331, city: "Denver", state: "CO" }
        },
        nearby: async () => [],
      },
    )
    expect(peak).toBeGreaterThan(1)
    expect(peak).toBeLessThanOrEqual(4)
    expect(pooled.shops.filter((shop) => shop.id.startsWith("review-shop-pool-"))).toHaveLength(6)
  })
})

async function saveShop(slug: string, zip: string, lat?: number, lon?: number) {
  await prisma.shop.upsert({
    where: { slug },
    update: { zip, city: "Denver, CO", lat: lat ?? null, lon: lon ?? null, demo: false, active: true },
    create: {
      slug,
      name: slug,
      city: "Denver, CO",
      zip,
      lat: lat ?? null,
      lon: lon ?? null,
      accent: "#111111",
      tagline: "Real shop",
      categories: "tint",
      notifyEmail: `${slug}@example.com`,
      active: true,
      demo: false,
    },
  })
}
