import { afterEach, describe, expect, it } from "vitest"
import { getProduct } from "@/lib/catalog"
import { applyOffer, matchOffer } from "@/lib/feeds/apply"
import { memoryFeedCache } from "@/lib/feeds/cache"
import { fetchCjOffers, parseCjProducts } from "@/lib/feeds/cj"
import { fetchImpactOffers, parseImpactItems } from "@/lib/feeds/impact"
import { loadCategoryOffers } from "@/lib/feeds/load"
import { fetchSemaProduct, parseSemaProduct } from "@/lib/feeds/sema"
import { fetchSovrnOffers, parseSovrnProducts } from "@/lib/feeds/sovrn"
import { FEED_DAY_MS } from "@/lib/feeds/types"
import impactFixture from "./fixtures/feeds/impact.json"
import cjFixture from "./fixtures/feeds/cj.json"
import sovrnFixture from "./fixtures/feeds/sovrn.json"
import semaFixture from "./fixtures/feeds/sema.json"

const KEYS = ["IMPACT_ACCOUNT_SID", "IMPACT_AUTH_TOKEN", "CJ_PERSONAL_TOKEN", "CJ_COMPANY_ID", "SOVRN_API_KEY", "SEMA_DATA_KEY"]

afterEach(() => {
  for (const key of KEYS) delete process.env[key]
})

describe("product feeds", () => {
  it("keeps illustrations when no feed credentials are set", async () => {
    let called = 0
    const fetchImpl = async () => {
      called += 1
      throw new Error("live feed")
    }
    const offers = await loadCategoryOffers("wheels", { fetchImpl, cache: memoryFeedCache(), now: 1_000 })
    expect(offers).toEqual([])
    expect(called).toBe(0)
    expect(await fetchSemaProduct({ brandAaiaId: "ENKE", partNumber: "RPF1" }, fetchImpl)).toEqual([])
    expect(called).toBe(0)
  })

  it("maps Impact, CJ, Sovrn, and SEMA fixtures onto catalog fields", () => {
    const impact = parseImpactItems(impactFixture)
    expect(impact[0]).toMatchObject({
      source: "impact",
      category: "wheels",
      imageUrl: "https://cdn.example/enkei-rpf1.jpg",
      imageCredit: "Image: CARiD",
      price: "$289.00",
      retailer: "CARiD",
      affiliateUrl: "https://carid.example/c/1?u=https%3A%2F%2Fwww.carid.com%2Fenkei-rpf1",
      fitment: { year: 2018, yearMax: 2024, make: "Honda", model: "Civic" },
    })
    expect(impact[1].imageUrl).toBeNull()
    expect(impact[1].price).toBeNull()

    const cj = parseCjProducts(cjFixture)
    expect(cj[0]).toMatchObject({
      source: "cj",
      brand: "RAYS",
      category: "wheels",
      price: "$499.00",
      retailer: "Tire Rack",
      imageCredit: "Image: Tire Rack",
      affiliateUrl: "https://www.anrdoezrs.net/click-1-2?url=https%3A%2F%2Fwww.tirerack.com%2Fte37",
    })

    const sovrn = parseSovrnProducts(sovrnFixture)
    expect(sovrn[0]).toMatchObject({
      source: "sovrn",
      category: "tint",
      price: "$64.50",
      retailer: "CARiD",
      imageUrl: "https://cdn.example/tint-20.jpg",
    })

    const sema = parseSemaProduct(semaFixture)
    expect(sema[0]).toMatchObject({
      source: "sema",
      category: "wheels",
      price: "$289.00",
      imageUrl: "https://cdn.example/sema-rpf1.jpg",
      imageCredit: "Image: Enkei",
      affiliateUrl: "https://shop.example/enkei-rpf1",
      fitment: { year: 2018, yearMax: 2024, make: "Honda", model: "Civic" },
    })

    const rpf1 = getProduct("enkei-rpf1")!
    const matched = applyOffer(rpf1, matchOffer(rpf1, impact))
    expect(matched.imageUrl).toBe("https://cdn.example/enkei-rpf1.jpg")
    expect(matched.imageCredit).toBe("Image: CARiD")
    expect(matched.feedPrice).toBe("$289.00")
    expect(matched.feedRetailer).toBe("CARiD")
    expect(matched.affiliateUrl).toContain("carid.example")
    expect(matched.feedFitment).toBe("Fits 2018–2024 Honda Civic")
    expect(matched.visual).toBe(rpf1.visual)

    const unmatched = applyOffer(getProduct("rays-te37")!, matchOffer(getProduct("rays-te37")!, impact))
    expect(unmatched.imageUrl).toBeUndefined()
    expect(matchOffer(rpf1, cj)?.id).toBeUndefined()
    expect(matchOffer(getProduct("rays-te37")!, cj)?.imageUrl).toBe("https://cdn.example/te37.jpg")
  })

  it("calls Impact, CJ, and Sovrn only through the injected fetch, and caches for a day", async () => {
    process.env.IMPACT_ACCOUNT_SID = "sid"
    process.env.IMPACT_AUTH_TOKEN = "token"
    process.env.CJ_PERSONAL_TOKEN = "cj-token"
    process.env.CJ_COMPANY_ID = "999"
    process.env.SOVRN_API_KEY = "sovrn-secret"
    const calls: { url: string; authorization: string; method: string }[] = []
    const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      calls.push({ url, authorization: String(init?.headers && (init.headers as Record<string, string>).Authorization), method: init?.method || "GET" })
      if (url.includes("api.impact.com")) return Response.json(impactFixture)
      if (url.includes("ads.api.cj.com")) return Response.json(cjFixture)
      if (url.includes("comparisons.sovrn.com")) return Response.json(sovrnFixture)
      throw new Error(`unexpected ${url}`)
    }
    const cache = memoryFeedCache()
    const now = 1_700_000_000_000
    const first = await loadCategoryOffers("wheels", { fetchImpl, cache, now })
    const second = await loadCategoryOffers("wheels", { fetchImpl, cache, now: now + FEED_DAY_MS - 1 })
    expect(second).toEqual(first)
    expect(calls).toHaveLength(3)
    expect(calls[0].url).toContain("/Mediapartners/sid/Catalogs/ItemSearch")
    expect(calls[0].url).toContain("Keyword=car+wheels")
    expect(calls[0].authorization).toBe(`Basic ${Buffer.from("sid:token").toString("base64")}`)
    expect(calls[1].method).toBe("POST")
    expect(calls[1].authorization).toBe("Bearer cj-token")
    expect(calls[2].authorization).toBe("secret sovrn-secret")
    expect(calls[2].url).toContain("/sites/sovrn-secret/compare/prices/usd_en/by/accuracy")
    expect(first.some((offer) => offer.imageUrl === "https://cdn.example/enkei-rpf1.jpg")).toBe(true)

    calls.length = 0
    await loadCategoryOffers("wheels", { fetchImpl, cache, now: now + FEED_DAY_MS })
    expect(calls).toHaveLength(3)
  })

  it("does not cache a failed source, and the SEMA stub requests one part", async () => {
    process.env.IMPACT_ACCOUNT_SID = "sid"
    process.env.IMPACT_AUTH_TOKEN = "token"
    let impactCalls = 0
    const fetchImpl = async () => {
      impactCalls += 1
      throw new Error("down")
    }
    const cache = memoryFeedCache()
    expect(await loadCategoryOffers("wheels", { fetchImpl, cache, now: 10 })).toEqual([])
    expect(await loadCategoryOffers("wheels", { fetchImpl, cache, now: 11 })).toEqual([])
    expect(impactCalls).toBe(2)

    process.env.SEMA_DATA_KEY = "sema-test"
    const semaFetch = async (input: RequestInfo | URL) => {
      const url = new URL(String(input))
      expect(url.origin + url.pathname).toBe("https://apps.semadata.org/sdapi/v2/products/product")
      expect(url.searchParams.get("token")).toBe("sema-test")
      expect(url.searchParams.get("brandaaiaid")).toBe("ENKE")
      expect(url.searchParams.get("partnumber")).toBe("RPF1-178")
      return Response.json(semaFixture)
    }
    const rows = await fetchSemaProduct({ brandAaiaId: "ENKE", partNumber: "RPF1-178" }, semaFetch)
    expect(rows[0].imageUrl).toBe("https://cdn.example/sema-rpf1.jpg")
    expect(await fetchImpactOffers("car wheels", async () => Response.json(impactFixture))).toHaveLength(2)
    process.env.CJ_PERSONAL_TOKEN = "cj-token"
    process.env.CJ_COMPANY_ID = "999"
    process.env.SOVRN_API_KEY = "sovrn-secret"
    expect(await fetchCjOffers("wheels", async () => Response.json(cjFixture))).toHaveLength(1)
    expect(await fetchSovrnOffers("tint", async () => Response.json(sovrnFixture))).toHaveLength(1)
  })
})
