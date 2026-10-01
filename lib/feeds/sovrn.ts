import { readEnv } from "@/lib/ai/providers"
import type { FeedOffer } from "@/lib/feeds/types"
import { asArray, formatFeedPrice, httpUrl, imageCredit, mapFeedCategory, parseFitmentText, textOf } from "@/lib/feeds/text"

export function sovrnConfigured() {
  return Boolean(readEnv("SOVRN_API_KEY"))
}

export function parseSovrnProducts(payload: unknown): FeedOffer[] {
  const body = payload && typeof payload === "object" && !Array.isArray(payload) ? (payload as Record<string, unknown>) : {}
  const rows = Array.isArray(payload) ? payload : asArray(body.products ?? body.results ?? body.items)
  const offers: FeedOffer[] = []
  for (const row of rows) {
    if (!row || typeof row !== "object") continue
    const item = row as Record<string, unknown>
    const name = textOf(item.name) || textOf(item.title)
    if (!name) continue
    const retailer = textOf(item.merchant) || textOf(item.merchantName) || textOf(item.retailer) || "Sovrn"
    const description = textOf(item.description)
    const imageUrl = httpUrl(item.image) || httpUrl(item.thumbnail)
    const amount = item.salePrice ?? item.retailPrice ?? item.price
    offers.push({
      source: "sovrn",
      id: textOf(item.id) || textOf(item.sku) || name,
      name,
      brand: textOf(item.brand) || textOf(item.manufacturer) || retailer,
      category: mapFeedCategory(textOf(item.category), name, description),
      imageUrl,
      imageCredit: imageUrl ? imageCredit(retailer) : null,
      price: formatFeedPrice(amount, item.currency),
      retailer,
      affiliateUrl: httpUrl(item.deeplink) || httpUrl(item.url) || httpUrl(item.link),
      fitment: parseFitmentText(`${name} ${description}`),
    })
  }
  return offers
}

/**
 * Sovrn Commerce price-comparison product API.
 * SOVRN_API_KEY is the site secret: Authorization is `secret <key>`, and the same key identifies the site.
 * Returns nothing when the key is missing.
 */
export async function fetchSovrnOffers(query: string, fetchImpl: typeof fetch = fetch): Promise<FeedOffer[]> {
  const key = readEnv("SOVRN_API_KEY")
  if (!key) return []
  const url = new URL(
    `https://comparisons.sovrn.com/api/affiliate/v3.5/sites/${encodeURIComponent(key)}/compare/prices/usd_en/by/accuracy`,
  )
  url.searchParams.set("search-keywords", query)
  url.searchParams.set("limit", "20")
  const response = await fetchImpl(url, {
    headers: { Authorization: `secret ${key}`, Accept: "application/json" },
  })
  if (!response.ok) return []
  return parseSovrnProducts(await response.json())
}
