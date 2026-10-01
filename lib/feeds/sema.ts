import { readEnv } from "@/lib/ai/providers"
import type { FeedFitment, FeedOffer } from "@/lib/feeds/types"
import { asArray, formatFeedPrice, httpUrl, imageCredit, mapFeedCategory, textOf } from "@/lib/feeds/text"

const PRODUCT_URL = "https://apps.semadata.org/sdapi/v2/products/product"

export function semaConfigured() {
  return Boolean(readEnv("SEMA_DATA_KEY"))
}

/**
 * Maps a SEMA Data v2 product payload (PIES-style digital assets, prices, and vehicles).
 * This is a stub: the category refresh does not crawl brands. Call fetchSemaProduct
 * with a brand AAIA id and part number once SEMA_DATA_KEY is set.
 */
export function parseSemaProduct(payload: unknown): FeedOffer[] {
  const body = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {}
  const product = (body.Product && typeof body.Product === "object" ? body.Product : body) as Record<string, unknown>
  const name = textOf(product.PartName) || textOf(product.Name) || textOf(product.PartNumber)
  if (!name) return []
  const brand = textOf(product.BrandName) || textOf(product.Brand) || "SEMA"
  const description = descriptionOf(product)
  const imageUrl = assetUrl(product)
  const retailer = brand
  return [
    {
      source: "sema",
      id: textOf(product.PartNumber) || name,
      name,
      brand,
      category: mapFeedCategory(textOf(product.Category), textOf(product.SubCategory), name, description),
      imageUrl,
      imageCredit: imageUrl ? imageCredit(retailer) : null,
      price: priceOf(product),
      retailer,
      affiliateUrl: httpUrl(product.BuyUrl) || httpUrl(product.Url),
      fitment: fitmentOf(product),
    },
  ]
}

/** One SEMA Data product lookup. Does not call the network unless SEMA_DATA_KEY is set. */
export async function fetchSemaProduct(
  input: { brandAaiaId: string; partNumber: string },
  fetchImpl: typeof fetch = fetch,
): Promise<FeedOffer[]> {
  const token = readEnv("SEMA_DATA_KEY")
  const brandAaiaId = input.brandAaiaId.trim()
  const partNumber = input.partNumber.trim()
  if (!token || !brandAaiaId || !partNumber) return []
  const url = new URL(PRODUCT_URL)
  url.searchParams.set("token", token)
  url.searchParams.set("brandaaiaid", brandAaiaId)
  url.searchParams.set("partnumber", partNumber)
  const response = await fetchImpl(url, { headers: { Accept: "application/json" } })
  if (!response.ok) return []
  return parseSemaProduct(await response.json())
}

function descriptionOf(product: Record<string, unknown>) {
  const direct = textOf(product.Description)
  if (direct) return direct
  for (const row of asArray(product.Descriptions)) {
    if (!row || typeof row !== "object") continue
    const text = textOf((row as Record<string, unknown>).Description)
    if (text) return text
  }
  return ""
}

function assetUrl(product: Record<string, unknown>) {
  const direct = httpUrl(product.ImageUrl)
  if (direct) return direct
  for (const row of asArray(product.DigitalAssets)) {
    if (!row || typeof row !== "object") continue
    const asset = row as Record<string, unknown>
    const url = httpUrl(asset.URI) || httpUrl(asset.Url) || httpUrl(asset.AssetURL)
    if (url) return url
  }
  return null
}

function priceOf(product: Record<string, unknown>) {
  const direct = formatFeedPrice(product.RetailPrice ?? product.Price, product.Currency)
  if (direct) return direct
  const prices = asArray(product.Prices)
  const preferred =
    prices.find((row) => row && typeof row === "object" && /^(RET|RMP)$/i.test(textOf((row as Record<string, unknown>).PriceType))) ||
    prices[0]
  if (!preferred || typeof preferred !== "object") return null
  const row = preferred as Record<string, unknown>
  return formatFeedPrice(row.Price ?? row.Amount, row.Currency || "USD")
}

function fitmentOf(product: Record<string, unknown>): FeedFitment | null {
  const vehicles = asArray(product.Vehicles ?? product.Fitments)
  for (const row of vehicles) {
    if (!row || typeof row !== "object") continue
    const vehicle = row as Record<string, unknown>
    const make = textOf(vehicle.Make) || textOf(vehicle.MakeName)
    const model = textOf(vehicle.Model) || textOf(vehicle.ModelName)
    const year = numberOf(vehicle.Year ?? vehicle.YearStart)
    const yearMax = numberOf(vehicle.YearEnd)
    if (!make && !model && !year) continue
    return { year, yearMax: yearMax && yearMax !== year ? yearMax : undefined, make: make || undefined, model: model || undefined }
  }
  return null
}

function numberOf(value: unknown) {
  const parsed = typeof value === "number" ? value : Number(textOf(value as string))
  return Number.isFinite(parsed) ? parsed : undefined
}
