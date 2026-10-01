import { readEnv } from "@/lib/ai/providers"
import type { FeedOffer } from "@/lib/feeds/types"
import { asArray, formatFeedPrice, httpUrl, imageCredit, mapFeedCategory, parseFitmentText, textOf } from "@/lib/feeds/text"

const ENDPOINT = "https://ads.api.cj.com/query"

const QUERY = `
  query CatalogProducts($companyId: ID!, $keywords: [String!]) {
    shoppingProducts(companyId: $companyId, keywords: $keywords, limit: 50) {
      resultList {
        id
        title
        description
        brand
        advertiserName
        imageLink
        link
        productType
        price { amount currency }
        salePrice { amount currency }
        linkCode(pid: $companyId) { clickUrl }
      }
    }
  }
`

export function cjConfigured() {
  return Boolean(readEnv("CJ_PERSONAL_TOKEN") && readEnv("CJ_COMPANY_ID"))
}

export function parseCjProducts(payload: unknown): FeedOffer[] {
  const body = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {}
  const data = (body.data && typeof body.data === "object" ? body.data : body) as Record<string, unknown>
  const products = (data.shoppingProducts && typeof data.shoppingProducts === "object" ? data.shoppingProducts : data.products) as
    | Record<string, unknown>
    | undefined
  const rows = asArray(products?.resultList)
  const offers: FeedOffer[] = []
  for (const row of rows) {
    if (!row || typeof row !== "object") continue
    const item = row as Record<string, unknown>
    const name = textOf(item.title) || textOf(item.name)
    if (!name) continue
    const retailer = textOf(item.advertiserName) || "CJ"
    const description = textOf(item.description)
    const priceNode = (item.salePrice && typeof item.salePrice === "object" ? item.salePrice : item.price) as Record<string, unknown> | undefined
    const linkCode = item.linkCode && typeof item.linkCode === "object" ? (item.linkCode as Record<string, unknown>) : {}
    const imageUrl = httpUrl(item.imageLink)
    offers.push({
      source: "cj",
      id: textOf(item.id) || name,
      name,
      brand: textOf(item.brand) || retailer,
      category: mapFeedCategory(textOf(item.productType), name, description),
      imageUrl,
      imageCredit: imageUrl ? imageCredit(retailer) : null,
      price: formatFeedPrice(priceNode?.amount, priceNode?.currency),
      retailer,
      affiliateUrl: httpUrl(linkCode.clickUrl) || httpUrl(item.link),
      fitment: parseFitmentText(`${name} ${description}`),
    })
  }
  return offers
}

/** CJ Product Feed GraphQL search. Returns nothing when the personal token or company id is missing. */
export async function fetchCjOffers(query: string, fetchImpl: typeof fetch = fetch): Promise<FeedOffer[]> {
  const token = readEnv("CJ_PERSONAL_TOKEN")
  const companyId = readEnv("CJ_COMPANY_ID")
  if (!token || !companyId) return []
  const response = await fetchImpl(ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ query: QUERY, variables: { companyId, keywords: query.split(/\s+/).filter(Boolean) } }),
  })
  if (!response.ok) return []
  return parseCjProducts(await response.json())
}
