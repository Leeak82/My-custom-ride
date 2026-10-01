import type { Product } from "@/lib/catalog"
import type { FeedOffer } from "@/lib/feeds/types"
import { fitmentLabel } from "@/lib/feeds/text"

const SKIP = new Set(["the", "and", "for", "with", "inch", "black", "white", "gloss", "matte", "satin", "wheel", "wheels", "tire", "tires"])

/** Pick the feed row that names this catalog part. Category must agree when the feed named one. */
export function matchOffer(product: Product, offers: FeedOffer[]): FeedOffer | null {
  let best: { offer: FeedOffer; score: number } | null = null
  const brand = product.brand.toLowerCase()
  const tokens = `${product.brand} ${product.model}`
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3 && !SKIP.has(token))
  for (const offer of offers) {
    if (offer.category && offer.category !== product.category) continue
    const haystack = `${offer.brand} ${offer.name}`.toLowerCase()
    let score = 0
    if (brand.length >= 3 && haystack.includes(brand)) score += 3
    for (const token of tokens) {
      if (haystack.includes(token)) score += 2
    }
    if (score < 4) continue
    if (!best || score > best.score) best = { offer, score }
  }
  return best?.offer ?? null
}

/** Copy licensed fields onto a product. An offer without an image leaves the illustration in place. */
export function applyOffer(product: Product, offer: FeedOffer | null): Product {
  if (!offer) return product
  const next: Product = { ...product }
  if (offer.imageUrl) {
    next.imageUrl = offer.imageUrl
    next.imageCredit = offer.imageCredit || undefined
  }
  if (offer.price) next.feedPrice = offer.price
  if (offer.retailer) next.feedRetailer = offer.retailer
  if (offer.affiliateUrl) {
    next.affiliateUrl = offer.affiliateUrl
    if (!next.sourceUrl) next.sourceUrl = offer.affiliateUrl
  }
  const fitment = fitmentLabel(offer.fitment)
  if (fitment) next.feedFitment = fitment
  return next
}

export function applyOffers(products: Product[], offers: FeedOffer[]): Product[] {
  return products.map((product) => applyOffer(product, matchOffer(product, offers)))
}
