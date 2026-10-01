import { affiliateId } from "@/lib/config"
import { productTitle, type Product, type RenderOptions } from "@/lib/catalog"

export type AffiliateLink = {
  retailer: string
  href: string
  placeholder: boolean
}

export function affiliateLinks(product: Product, options: RenderOptions = {}): AffiliateLink[] {
  const query = encodeURIComponent(
    product.category === "tint" && options.film
      ? `${options.film} window tint`
      : product.searchQuery,
  )
  const links: AffiliateLink[] = []
  const retailers = new Set(product.retailers)
  if (product.category === "tint" && options.film) retailers.add("carid")

  if (retailers.has("carid")) links.push(searchLink("CARiD", "carid", query))
  if (retailers.has("tirerack")) links.push(searchLink("Tire Rack", "tirerack", query))
  if (retailers.has("metro")) links.push(searchLink("Metro Restyling", "metro", query))
  if (product.sourceUrl) {
    links.push({ retailer: product.brand, placeholder: false, href: product.sourceUrl })
  }
  return links
}

function searchLink(retailer: string, id: "carid" | "tirerack" | "metro", query: string): AffiliateLink {
  const code = affiliateId(id)
  const plain = !code || code.startsWith("CARMODZ_")
  if (id === "carid") {
    const href = plain
      ? `https://www.carid.com/search.html?q=${query}`
      : `https://www.carid.com/search.html?q=${query}&AID=${encodeURIComponent(code)}`
    return { retailer, placeholder: false, href }
  }
  if (id === "tirerack") {
    const href = plain
      ? `https://www.tirerack.com/content/tirerack/desktop/en/homepage.html?search=${query}`
      : `https://www.tirerack.com/content/tirerack/desktop/en/homepage.html?gcid=${encodeURIComponent(code)}&search=${query}`
    return { retailer, placeholder: false, href }
  }
  const href = plain
    ? `https://www.metrorestyling.com/search?q=${query}`
    : `https://www.metrorestyling.com/search?q=${query}&aff=${encodeURIComponent(code)}`
  return { retailer, placeholder: false, href }
}

export function lookSummary(product: Product) {
  return productTitle(product)
}
