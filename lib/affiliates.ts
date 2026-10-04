import { audienceOf, productTitle, type CategoryId, type Product, type RenderOptions } from "@/lib/catalog"

export type AffiliateLink = {
  retailer: string
  href: string
  placeholder: boolean
}

export type AffiliateVehicle = {
  year?: number | null
  make?: string | null
  model?: string | null
  trim?: string | null
  body?: string | null
  class?: "car" | "motorcycle" | null
  listed?: boolean | null
}

export const AFFILIATE_DISCLOSURE =
  "Some buy links are affiliate links. If you purchase through them, My Custom Ride may earn a commission at no extra cost to you."

const NAMES: Record<string, string> = {
  carid: "CARiD",
  tirerack: "Tire Rack",
  amazon: "Amazon",
  ebay: "eBay",
  crutchfield: "Crutchfield",
  sonic: "Sonic Electronix",
  realtruck: "RealTruck",
  revzilla: "RevZilla",
  autoanything: "AutoAnything",
  discounttire: "Discount Tire",
}

/** Public CARiD category paths: /<make>-<model>-<category>/. */
const CARID_CATEGORY: Partial<Record<CategoryId, string>> = {
  wheels: "wheels",
  mwheels: "wheels",
  wrap: "vinyl-wraps",
  tint: "window-tint",
  stance: "suspension",
  bodykit: "body-kits",
  lights: "headlights",
  interior: "seat-covers",
  upholstery: "seat-covers",
  audio: "car-audio",
  exhaust: "exhaust-systems",
  calipers: "brake-calipers",
  underglow: "underglow-lighting",
}

const ORDER = [
  "carid",
  "tirerack",
  "discounttire",
  "autoanything",
  "amazon",
  "ebay",
  "crutchfield",
  "sonic",
  "realtruck",
  "revzilla",
]

export function affiliateLinks(
  product: Product,
  options: RenderOptions = {},
  vehicle?: AffiliateVehicle | null,
): AffiliateLink[] {
  const query = searchText(product, options, vehicle)
  const links = retailerSet(product).map((id) => ({
    retailer: NAMES[id] || id,
    href: hrefFor(id, product, options, vehicle, query),
    placeholder: false,
  }))
  if (product.sourceUrl && !links.some((link) => link.href === product.sourceUrl)) {
    links.push({ retailer: product.brand, placeholder: false, href: product.sourceUrl })
  }
  return links
}

function retailerSet(product: Product) {
  const set = new Set<string>(product.retailers.filter((id) => id !== "direct"))
  set.delete("metro")
  if (product.category === "wrap" || product.category === "tint") {
    set.add("carid")
    set.add("amazon")
    set.add("ebay")
  }
  if (product.category === "audio") {
    set.add("crutchfield")
    set.add("sonic")
  }
  if (product.category === "stance") set.add("realtruck")
  if (product.category === "wheels") set.add("discounttire")
  if (set.has("carid") && product.category !== "wrap" && product.category !== "tint") set.add("autoanything")
  if (audienceOf(product.category) === "motorcycle") set.add("revzilla")
  return ORDER.filter((id) => set.has(id))
}

function hrefFor(
  id: string,
  product: Product,
  options: RenderOptions,
  vehicle: AffiliateVehicle | null | undefined,
  query: string,
) {
  if (id === "carid") return prefer(caridDestination(product, query, vehicle), impactLink(process.env.IMPACT_CARID_BASE), true)
  if (id === "tirerack") return prefer(tireRackDestination(product, query, vehicle), cjLink(process.env.CJ_TIRERACK_AID), true)
  if (id === "autoanything") return prefer(searchUrl("https://www.autoanything.com/search", "q", query), cjLink(process.env.CJ_AUTOANYTHING_AID), true)
  if (id === "discounttire") return prefer(searchUrl("https://www.discounttire.com/tires/search", "q", query), cjLink(process.env.CJ_DISCOUNTTIRE_AID), true)
  if (id === "realtruck") return prefer(searchUrl("https://www.realtruck.com/search/", "q", query), impactLink(process.env.IMPACT_REALTRUCK_BASE), true)
  if (id === "revzilla") return prefer(searchUrl("https://www.revzilla.com/search", "query", query), impactLink(process.env.IMPACT_REVZILLA_BASE), true)
  if (id === "crutchfield") return prefer(searchUrl("https://www.crutchfield.com/shopsearch/search.aspx", "search", query), null, true)
  if (id === "sonic") return prefer(searchUrl("https://www.sonicelectronix.com/search", "q", query), null, true)
  if (id === "amazon") return amazonDestination(query)
  if (id === "ebay") return ebayDestination(query)
  return searchUrl("https://www.carid.com/search.html", "q", query)
}

/** Direct network, then Sovrn, then the plain retailer URL. Amazon and eBay stay on their own programs. */
function prefer(
  destination: string,
  direct: ((destination: string) => string) | null,
  allowSovrn: boolean,
) {
  if (direct) return direct(destination)
  if (allowSovrn) {
    const key = process.env.SOVRN_COMMERCE_KEY?.trim()
    if (key) return `https://redirect.viglink.com?key=${encodeURIComponent(key)}&u=${encodeURIComponent(destination)}`
  }
  return destination
}

function impactLink(base: string | undefined) {
  const raw = base?.trim()
  if (!raw) return null
  try {
    new URL(raw)
  } catch {
    return null
  }
  return (destination: string) => {
    const url = new URL(raw)
    url.searchParams.set("u", destination)
    return url.toString()
  }
}

function cjLink(aid: string | undefined) {
  const publisher = process.env.CJ_PUBLISHER_ID?.trim()
  const advertiser = aid?.trim()
  if (!publisher || !advertiser) return null
  if (!/^[A-Za-z0-9_-]+$/.test(publisher) || !/^[A-Za-z0-9_-]+$/.test(advertiser)) return null
  return (destination: string) =>
    `https://www.anrdoezrs.net/click-${publisher}-${advertiser}?url=${encodeURIComponent(destination)}`
}

function caridDestination(product: Product, query: string, vehicle?: AffiliateVehicle | null) {
  const category = CARID_CATEGORY[product.category]
  const make = pathSlug(vehicle?.make)
  const model = pathSlug(vehicle?.model)
  if (category && make && model) return `https://www.carid.com/${make}-${model}-${category}/`
  return `https://www.carid.com/search.html?q=${encodeURIComponent(query)}`
}

function tireRackDestination(product: Product, query: string, vehicle?: AffiliateVehicle | null) {
  const section = product.category === "stance" ? "suspension" : product.category === "wheels" || product.category === "mwheels" ? "wheels" : null
  if (section && vehicle?.make && vehicle.model && vehicle.year) {
    const params = new URLSearchParams({
      autoMake: vehicle.make,
      autoModel: vehicle.model,
      autoYear: String(vehicle.year),
    })
    if (vehicle.trim) params.set("autoModClar", vehicle.trim)
    return `https://www.tirerack.com/${section}/results.jsp?${params}`
  }
  return `https://www.tirerack.com/content/tirerack/desktop/en/homepage.html?search=${encodeURIComponent(query)}`
}

function amazonDestination(query: string) {
  const url = new URL("https://www.amazon.com/s")
  url.searchParams.set("k", query)
  const tag = process.env.AMAZON_ASSOC_TAG?.trim()
  if (tag && /^[A-Za-z0-9-]+$/.test(tag)) url.searchParams.set("tag", tag)
  return url.toString()
}

function ebayDestination(query: string) {
  const url = new URL("https://www.ebay.com/sch/i.html")
  url.searchParams.set("_nkw", query)
  const campid = process.env.EBAY_CAMPID?.trim()
  if (campid && /^[0-9]+$/.test(campid)) {
    url.searchParams.set("mkcid", "1")
    url.searchParams.set("mkrid", "711-53200-19255-0")
    url.searchParams.set("siteid", "0")
    url.searchParams.set("campid", campid)
    url.searchParams.set("toolid", "10001")
    url.searchParams.set("mkevt", "1")
  }
  return url.toString()
}

function searchUrl(base: string, key: string, query: string) {
  const url = new URL(base)
  url.searchParams.set(key, query)
  return url.toString()
}

function searchText(product: Product, options: RenderOptions, vehicle?: AffiliateVehicle | null) {
  const part = product.category === "tint" && options.film ? `${options.film} window tint film` : product.searchQuery
  const car = [vehicle?.year, vehicle?.make, vehicle?.model, vehicle?.trim].filter(Boolean).join(" ")
  return car ? `${car} ${part}` : part
}

function pathSlug(value?: string | null) {
  const slug = (value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
  return slug || null
}

export function lookSummary(product: Product) {
  return productTitle(product)
}
