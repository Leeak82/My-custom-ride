import { afterEach, describe, expect, it } from "vitest"
import { AFFILIATE_DISCLOSURE, affiliateLinks } from "@/lib/affiliates"
import { getProduct } from "@/lib/catalog"
import { toDto } from "@/lib/render-job"

const KEYS = [
  "SOVRN_COMMERCE_KEY",
  "IMPACT_CARID_BASE",
  "IMPACT_REALTRUCK_BASE",
  "IMPACT_REVZILLA_BASE",
  "CJ_PUBLISHER_ID",
  "CJ_TIRERACK_AID",
  "CJ_AUTOANYTHING_AID",
  "CJ_DISCOUNTTIRE_AID",
  "AMAZON_ASSOC_TAG",
  "EBAY_CAMPID",
]

const civic = { year: 2018, make: "Honda", model: "Civic", trim: "LX" }

afterEach(() => {
  for (const key of KEYS) delete process.env[key]
})

describe("affiliate link builders", () => {
  it("uses a direct network before Sovrn, and Sovrn before a plain link", () => {
    const product = getProduct("enkei-rpf1")!
    process.env.SOVRN_COMMERCE_KEY = "sovrn-key"
    const wrapped = affiliateLinks(product).find((link) => link.retailer === "CARiD")!
    const wrappedUrl = new URL(wrapped.href)
    expect(wrappedUrl.origin + wrappedUrl.pathname).toBe("https://redirect.viglink.com/")
    expect(wrappedUrl.searchParams.get("key")).toBe("sovrn-key")
    expect(wrappedUrl.searchParams.get("u")).toContain("https://www.carid.com/search.html?q=")

    process.env.IMPACT_CARID_BASE = "https://carid.example/c/1"
    const impact = affiliateLinks(product).find((link) => link.retailer === "CARiD")!
    const impactUrl = new URL(impact.href)
    expect(impactUrl.origin).toBe("https://carid.example")
    expect(impactUrl.searchParams.get("u")).toContain("https://www.carid.com/")
    expect(impact.href).not.toContain("viglink.com")

    process.env.IMPACT_CARID_BASE = "not a url"
    const fellThrough = affiliateLinks(product).find((link) => link.retailer === "CARiD")!
    expect(fellThrough.href).toContain("redirect.viglink.com")
  })

  it("deep-links Tire Rack and CARiD for a known vehicle", () => {
    process.env.CJ_PUBLISHER_ID = "pid123"
    process.env.CJ_TIRERACK_AID = "aid456"
    const links = affiliateLinks(getProduct("enkei-rpf1")!, {}, civic)
    const carid = links.find((link) => link.retailer === "CARiD")!
    expect(carid.href).toBe("https://www.carid.com/honda-civic-wheels/")
    const tire = new URL(links.find((link) => link.retailer === "Tire Rack")!.href)
    expect(tire.hostname).toBe("www.anrdoezrs.net")
    expect(tire.pathname).toBe("/click-pid123-aid456")
    const destination = new URL(tire.searchParams.get("url") || "")
    expect(destination.pathname).toBe("/wheels/results.jsp")
    expect(destination.searchParams.get("autoMake")).toBe("Honda")
    expect(destination.searchParams.get("autoModel")).toBe("Civic")
    expect(destination.searchParams.get("autoYear")).toBe("2018")
    expect(destination.searchParams.get("autoModClar")).toBe("LX")
    expect(links.every((link) => link.placeholder === false)).toBe(true)
    expect(links.map((link) => link.href).join(" ")).not.toMatch(/AFFILIATE_|CARMODZ_|AID=/)
  })

  it("adds Amazon and eBay tags without wrapping them, and drops Metro", () => {
    process.env.SOVRN_COMMERCE_KEY = "sovrn-key"
    process.env.AMAZON_ASSOC_TAG = "mcr-20"
    process.env.EBAY_CAMPID = "12345"
    const wrap = affiliateLinks(getProduct("3m-2080-g12")!, {}, civic)
    expect(wrap.map((link) => link.retailer)).toEqual(["CARiD", "Amazon", "eBay"])
    expect(wrap.map((link) => link.href).join(" ")).not.toContain("metro")
    const amazon = new URL(wrap.find((link) => link.retailer === "Amazon")!.href)
    expect(amazon.hostname).toBe("www.amazon.com")
    expect(amazon.searchParams.get("tag")).toBe("mcr-20")
    expect(amazon.href).not.toContain("viglink")
    const ebay = new URL(wrap.find((link) => link.retailer === "eBay")!.href)
    expect(ebay.searchParams.get("campid")).toBe("12345")
    expect(ebay.searchParams.get("mkcid")).toBe("1")
    expect(ebay.searchParams.get("toolid")).toBe("10001")
    expect(ebay.href).not.toContain("viglink")
    const carid = new URL(wrap.find((link) => link.retailer === "CARiD")!.href)
    expect(decodeURIComponent(carid.searchParams.get("u") || "")).toBe("https://www.carid.com/honda-civic-vinyl-wraps/")

    process.env.EBAY_CAMPID = "not-digits"
    const plainEbay = new URL(affiliateLinks(getProduct("3m-2080-g12")!).find((link) => link.retailer === "eBay")!.href)
    expect(plainEbay.searchParams.get("campid")).toBeNull()
  })

  it("routes tint film to CARiD, Amazon, and eBay", () => {
    const tint = affiliateLinks(getProduct("tint-20")!, { film: "3M Ceramic IR" }, civic)
    expect(tint.map((link) => link.retailer)).toEqual(["CARiD", "Amazon", "eBay"])
    expect(tint[0]?.href).toBe("https://www.carid.com/honda-civic-window-tint/")
    expect(tint[1]?.href).toContain("3M+Ceramic+IR")
  })

  it("keeps a manufacturer page plain and adds RevZilla for a motorcycle part", () => {
    process.env.SOVRN_COMMERCE_KEY = "sovrn-key"
    process.env.IMPACT_REVZILLA_BASE = "https://revzilla.example/c/9"
    const links = affiliateLinks(getProduct("akrapovic-mt07-racing")!, {}, { year: 2022, make: "Yamaha", model: "MT-07" })
    const maker = links.find((link) => link.retailer === "Akrapovič")
    expect(maker?.href).toContain("cyclegear.com")
    expect(maker?.href).not.toContain("viglink")
    const rev = new URL(links.find((link) => link.retailer === "RevZilla")!.href)
    expect(rev.origin).toBe("https://revzilla.example")
    expect(rev.searchParams.get("u")).toContain("revzilla.com/search")
  })

  it("stores the vehicle on the render and uses it for buy links", () => {
    const dto = toDto({
      id: "render_affiliate",
      category: "wheels",
      productId: "enkei-rpf1",
      label: "Enkei RPF1",
      optionLabel: "Gold",
      demo: true,
      watermarked: false,
      provider: "demo",
      model: "demo",
      costUsd: 0,
      attempts: 1,
      qaJson: JSON.stringify({ inside: 0, outside: 0, retried: false, passed: true }),
      shareToken: null,
      createdAt: new Date("2026-10-01T00:00:00.000Z"),
      carLabel: "2018 Honda Civic",
      shopSlug: null,
      parentRenderId: null,
      uploadId: "upload_1",
      optionsJson: JSON.stringify({ finish: "Gold", _vehicle: civic }),
    })
    expect(dto.links.find((link) => link.retailer === "CARiD")?.href).toBe("https://www.carid.com/honda-civic-wheels/")
    expect(dto.links.find((link) => link.retailer === "Tire Rack")?.href).toContain("autoModClar=LX")
  })

  it("uses one disclosure sentence", () => {
    expect(AFFILIATE_DISCLOSURE).toBe(
      "Some buy links are affiliate links. If you purchase through them, My Custom Ride may earn a commission at no extra cost to you.",
    )
  })
})
