import type { CategoryId } from "@/lib/catalog"

export type FeedSource = "impact" | "cj" | "sovrn" | "sema"

export type FeedFitment = {
  year?: number
  yearMax?: number
  make?: string
  model?: string
}

/** One licensed row from a product feed. Empty credentials never produce these. */
export type FeedOffer = {
  source: FeedSource
  id: string
  name: string
  brand: string
  category: CategoryId | null
  imageUrl: string | null
  imageCredit: string | null
  price: string | null
  retailer: string
  affiliateUrl: string | null
  fitment: FeedFitment | null
}

export const FEED_DAY_MS = 24 * 60 * 60 * 1000
