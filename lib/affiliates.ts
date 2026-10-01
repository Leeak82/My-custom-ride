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

  if (retailers.has("carid")) {
    const id = affiliateId("carid")
    links.push({
      retailer: "CARiD",
      placeholder: id.startsWith("CARMODZ_"),
      href: `https://www.carid.com/search.html?q=${query}&AID=${encodeURIComponent(id)}`,
    })
  }
  if (retailers.has("tirerack")) {
    const id = affiliateId("tirerack")
    links.push({
      retailer: "Tire Rack",
      placeholder: id.startsWith("CARMODZ_"),
      href: `https://www.tirerack.com/content/tirerack/desktop/en/homepage.html?gcid=${encodeURIComponent(id)}&search=${query}`,
    })
  }
  if (retailers.has("metro")) {
    const id = affiliateId("metro")
    links.push({
      retailer: "Metro Restyling",
      placeholder: id.startsWith("CARMODZ_"),
      href: `https://www.metrorestyling.com/search?q=${query}&aff=${encodeURIComponent(id)}`,
    })
  }
  if (product.sourceUrl) {
    links.push({ retailer: product.brand, placeholder: false, href: product.sourceUrl })
  }
  return links.map((link) => ({ ...link, href: link.href }))
}

export function lookSummary(product: Product) {
  return productTitle(product)
}
