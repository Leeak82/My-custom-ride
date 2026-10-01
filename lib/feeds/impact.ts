import { readEnv } from "@/lib/ai/providers"
import type { FeedOffer } from "@/lib/feeds/types"
import { asArray, formatFeedPrice, httpUrl, imageCredit, mapFeedCategory, parseFitmentText, textOf } from "@/lib/feeds/text"

const ROOT = "https://api.impact.com"

export function impactConfigured() {
  return Boolean(readEnv("IMPACT_ACCOUNT_SID") && readEnv("IMPACT_AUTH_TOKEN"))
}

export function parseImpactItems(payload: unknown, retailerHint = ""): FeedOffer[] {
  const body = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {}
  const rows = asArray(body.Items ?? body.CatalogItems ?? body.Item)
  const offers: FeedOffer[] = []
  for (const row of rows) {
    if (!row || typeof row !== "object") continue
    const item = row as Record<string, unknown>
    const name = textOf(item.Name)
    if (!name) continue
    const retailer = textOf(item.CampaignName) || textOf(item.AdvertiserName) || retailerHint || "Impact"
    const description = textOf(item.Description)
    const categoryText = textOf(item.Category) || textOf(item.SubCategory)
    const imageUrl = httpUrl(item.ImageUrl) || firstHttp(item.ImageUrls)
    const affiliateUrl = httpUrl(item.Url) || httpUrl(item.MobileUrl)
    const fitment = parseFitmentText(`${name} ${description}`)
    offers.push({
      source: "impact",
      id: textOf(item.Id) || textOf(item.CatalogItemId) || name,
      name,
      brand: textOf(item.Manufacturer) || retailer,
      category: mapFeedCategory(categoryText, name, description),
      imageUrl,
      imageCredit: imageUrl ? imageCredit(retailer) : null,
      price: formatFeedPrice(item.CurrentPrice ?? item.OriginalPrice, item.Currency),
      retailer,
      affiliateUrl,
      fitment,
    })
  }
  return offers
}

export function parseImpactCatalogs(payload: unknown): { id: string; name: string }[] {
  const body = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {}
  return asArray(body.Catalogs)
    .map((row) => {
      if (!row || typeof row !== "object") return null
      const item = row as Record<string, unknown>
      const id = textOf(item.Id)
      if (!id) return null
      return { id, name: textOf(item.AdvertiserName) || textOf(item.CampaignName) || textOf(item.Name) }
    })
    .filter((row): row is { id: string; name: string } => Boolean(row))
}

/** Partner Catalogs API. Returns nothing when the account SID or auth token is missing. */
export async function fetchImpactOffers(query: string, fetchImpl: typeof fetch = fetch): Promise<FeedOffer[]> {
  const sid = readEnv("IMPACT_ACCOUNT_SID")
  const token = readEnv("IMPACT_AUTH_TOKEN")
  if (!sid || !token) return []
  const headers = {
    Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
    Accept: "application/json",
  }
  const search = new URL(`${ROOT}/Mediapartners/${encodeURIComponent(sid)}/Catalogs/ItemSearch`)
  search.searchParams.set("Keyword", query)
  search.searchParams.set("PageSize", "50")
  search.searchParams.set("Page", "1")
  const found = await fetchImpl(search, { headers })
  if (found.ok) return parseImpactItems(await found.json())
  const catalogsResponse = await fetchImpl(new URL(`${ROOT}/Mediapartners/${encodeURIComponent(sid)}/Catalogs`), { headers })
  if (!catalogsResponse.ok) return []
  const catalogs = parseImpactCatalogs(await catalogsResponse.json()).slice(0, 3)
  const offers: FeedOffer[] = []
  for (const catalog of catalogs) {
    const items = new URL(`${ROOT}/Mediapartners/${encodeURIComponent(sid)}/Catalogs/${encodeURIComponent(catalog.id)}/Items`)
    items.searchParams.set("Keyword", query)
    items.searchParams.set("PageSize", "50")
    items.searchParams.set("Page", "1")
    const response = await fetchImpl(items, { headers })
    if (!response.ok) continue
    offers.push(...parseImpactItems(await response.json(), catalog.name))
  }
  return offers
}

function firstHttp(value: unknown): string | null {
  for (const entry of asArray(value)) {
    const url = httpUrl(entry)
    if (url) return url
  }
  return null
}
