import { afterAll, describe, expect, it } from "vitest"
import { prisma } from "@/lib/db"
import { routeLead } from "@/lib/lead-route"
import { milesBetween, sameState, shopCategory } from "@/lib/shops/geo"
import { findShops, SHOP_EMPTY_NOTE } from "@/lib/shops"
import { assembleNearby, isDemoShop } from "@/lib/shops/rank"
import { parseOverpass } from "@/lib/shops/overpass"
import { parsePhoton } from "@/lib/shops/photon"
import type { ShopHit } from "@/lib/shops/types"

const TACOMA = { lat: 47.1464, lon: -122.4572, city: "Tacoma", state: "WA" }
const AUSTIN = { lat: 30.2672, lon: -97.7431, city: "Austin", state: "TX" }
const SLUG = "harbor-nearby"

function geocode(zip: string) {
  if (zip === "98444") return Promise.resolve({ ...TACOMA })
  return Promise.resolve(null)
}

describe("nearby shops", () => {
  afterAll(async () => {
    await prisma.shop.deleteMany({ where: { slug: SLUG } })
  })

  it("keeps Tacoma and Austin far apart and reads a shop category", () => {
    expect(milesBetween(TACOMA, AUSTIN)).toBeGreaterThan(25)
    expect(sameState("Washington", "WA")).toBe(true)
    expect(sameState("TX", "WA")).toBe(false)
    expect(shopCategory({ shop: "tyres" }, "S & S Tire")).toBe("Wheels")
    expect(shopCategory({ shop: "car" }, "Dealer")).toBe("Repair")
    expect(isDemoShop({ slug: "northline", demo: false })).toBe(true)
    expect(isDemoShop({ slug: "harbor-tint", demo: false, notifyEmail: "harbor@example.com" } as { slug: string; demo: boolean })).toBe(false)
  })

  it("drops unnamed dealers and keeps a named repair shop", () => {
    const places = parseOverpass({
      elements: [
        { type: "node", id: 1, lat: 47.15, lon: -122.45, tags: { shop: "car", name: "City Motors" } },
        { type: "node", id: 2, lat: 47.15, lon: -122.45, tags: { shop: "car_repair" } },
        { type: "node", id: 3, lat: 47.16, lon: -122.46, tags: { shop: "car_repair", name: "Paulson's Auto Repair", "addr:city": "Tacoma", "addr:state": "WA", phone: "+1-253-555-0100" } },
      ],
    })
    expect(places.map((place) => place.name)).toEqual(["Paulson's Auto Repair"])
    expect(places[0]?.category).toBe("Repair")
    expect(places[0]?.city).toBe("Tacoma")
    const photon = parsePhoton({
      features: [
        { geometry: { coordinates: [-122.45, 47.159] }, properties: { name: "Paulson's Auto Repair", city: "Tacoma", state: "Washington", osm_id: 9, osm_key: "shop", osm_value: "car_repair" } },
        { geometry: { coordinates: [-97.74, 30.27] }, properties: { name: "Austin Motors", city: "Austin", state: "Texas", osm_id: 10, osm_key: "shop", osm_value: "car_repair" } },
        { geometry: { coordinates: [-122.45, 47.16] }, properties: { name: "City Motors", city: "Tacoma", state: "WA", osm_id: 11, osm_key: "shop", osm_value: "car" } },
      ],
    }, TACOMA)
    expect(photon.map((place) => place.name)).toEqual(["Paulson's Auto Repair"])
    expect(photon[0]?.state).toBe("WA")
  })

  it("ranks a nearby partner first and hides out-of-state and demo shops", () => {
    const partner: ShopHit = {
      id: "harbor",
      name: "Harbor Tint",
      address: null,
      city: "Tacoma",
      zip: "98402",
      kinds: ["tint"],
      partner: true,
      source: "partner",
      mapsUrl: null,
      lat: TACOMA.lat,
      lon: TACOMA.lon,
      state: "WA",
      demo: false,
    }
    const demo: ShopHit = { ...partner, id: "northline", name: "Northline Tint & Wrap", demo: true, zip: "98444" }
    const austinPartner: ShopHit = { ...partner, id: "austin-wrap", name: "Austin Wrap", city: "Austin", state: "TX", lat: AUSTIN.lat, lon: AUSTIN.lon, zip: "78701" }
    const ranked = assembleNearby({
      origin: TACOMA,
      kind: "wheels",
      partners: [demo, austinPartner, partner],
      places: [
        { id: "tire", name: "S & S Tire", lat: 47.19, lon: -122.46, city: "Tacoma", state: "WA", phone: null, category: "Wheels", address: null },
        { id: "parts", name: "NAPA", lat: 47.16, lon: -122.45, city: "Tacoma", state: "WA", phone: null, category: "Parts", address: null },
        { id: "repair", name: "Paulson's Auto Repair", lat: 47.17, lon: -122.45, city: "Tacoma", state: "WA", phone: null, category: "Repair", address: null },
        { id: "tx", name: "Lone Star Tint", lat: 47.15, lon: -122.45, city: "Austin", state: "TX", phone: null, category: "Tint", address: null },
        { id: "far", name: "Far Repair", lat: 47.7, lon: -122.45, city: "Tacoma", state: "WA", phone: null, category: "Repair", address: null },
      ],
    })
    expect(ranked.map((shop) => shop.name)).toEqual(["Harbor Tint", "NAPA", "Paulson's Auto Repair", "S & S Tire"])
    expect(ranked[0]?.partner).toBe(true)
    expect(ranked[0]?.distanceMiles).toBeLessThan(1)
    expect(ranked.every((shop) => (shop.distanceMiles ?? 99) <= 25)).toBe(true)
    expect(ranked.every((shop) => shop.state === "WA")).toBe(true)
    expect(ranked[1]?.mapsUrl).toContain("google.com/maps")
  })

  it("returns Tacoma shops for 98444 and never the Austin demo shop", async () => {
    await prisma.shop.upsert({
      where: { slug: SLUG },
      update: { demo: false, active: true, zip: "98444", city: "Tacoma, WA" },
      create: {
        slug: SLUG,
        name: "Harbor Tint",
        city: "Tacoma, WA",
        zip: "98444",
        accent: "#111111",
        tagline: "Real shop",
        categories: "tint,wrap",
        notifyEmail: "harbor@example.com",
        active: true,
        demo: false,
      },
    })
    const found = await findShops(
      { zip: "98444", kind: "wheels" },
      {
        geocode,
        nearby: async () => [
          { id: "tire", name: "S & S Tire", lat: 47.16, lon: -122.45, city: "Tacoma", state: "WA", phone: "+1-253-555-0199", category: "Wheels", address: "1 Main" },
        ],
      },
    )
    expect(found.place).toEqual({ city: "Tacoma", state: "WA" })
    expect(found.note).toContain("Tacoma")
    expect(found.note.toLowerCase()).not.toContain("not available")
    expect(found.shops.map((shop) => shop.name)).toEqual(["Harbor Tint", "S & S Tire"])
    expect(found.shops[0]?.partner).toBe(true)
    expect(found.shops.some((shop) => /northline/i.test(shop.name) || /austin/i.test(shop.city || ""))).toBe(false)

    const empty = await findShops({ zip: "98444", kind: "wheels" }, { geocode, nearby: async () => [] })
    const names = empty.shops.map((shop) => shop.name)
    expect(names).toContain("Harbor Tint")
    expect(names).not.toContain("Northline Tint & Wrap")
    expect(empty.note.toLowerCase()).not.toContain("not available")

    await prisma.shop.delete({ where: { slug: SLUG } })
    const none = await findShops({ zip: "98444", kind: "audio" }, { geocode, nearby: async () => [] })
    expect(none.shops).toEqual([])
    expect(none.note).toBe(SHOP_EMPTY_NOTE)
  })

  it("sends a quote only to a real shop", async () => {
    await prisma.shop.upsert({
      where: { slug: SLUG },
      update: { demo: false, active: true },
      create: {
        slug: SLUG,
        name: "Harbor Tint",
        city: "Tacoma, WA",
        zip: "98444",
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
      zip: "98444",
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
      zip: "98444",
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
})
