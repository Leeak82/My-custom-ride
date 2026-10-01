import type { CategoryId } from "@/lib/catalog"
import { catalog } from "@/lib/catalog"
import { defaultFeedCache, feedCacheKey, type FeedCache } from "@/lib/feeds/cache"
import { fetchCjOffers, cjConfigured } from "@/lib/feeds/cj"
import { fetchImpactOffers, impactConfigured } from "@/lib/feeds/impact"
import { fetchSovrnOffers, sovrnConfigured } from "@/lib/feeds/sovrn"
import { categoryQuery } from "@/lib/feeds/text"
import type { FeedOffer, FeedSource } from "@/lib/feeds/types"

const IDS = new Set(catalog.categories.map((category) => category.id))

export function isFeedCategory(value: string | null): value is CategoryId {
  return Boolean(value && IDS.has(value as CategoryId))
}

type Source = {
  id: FeedSource
  ready: () => boolean
  load: (query: string, fetchImpl: typeof fetch) => Promise<FeedOffer[]>
}

const SOURCES: Source[] = [
  { id: "impact", ready: impactConfigured, load: fetchImpactOffers },
  { id: "cj", ready: cjConfigured, load: fetchCjOffers },
  { id: "sovrn", ready: sovrnConfigured, load: fetchSovrnOffers },
]

/**
 * Licensed offers for one category. Sources without credentials are skipped and never called.
 * A successful response is reused for 24 hours. SEMA stays on fetchSemaProduct; it is not crawled here.
 */
export async function loadCategoryOffers(
  category: CategoryId,
  options: { fetchImpl?: typeof fetch; cache?: FeedCache; now?: number } = {},
): Promise<FeedOffer[]> {
  const fetchImpl = options.fetchImpl ?? fetch
  const cache = options.cache ?? defaultFeedCache()
  const now = options.now ?? Date.now()
  const query = categoryQuery(category)
  const offers: FeedOffer[] = []
  for (const source of SOURCES) {
    if (!source.ready()) continue
    const key = feedCacheKey(source.id, category)
    const cached = cache.get(key, now)
    if (cached) {
      offers.push(...cached)
      continue
    }
    try {
      const rows = await source.load(query, fetchImpl)
      cache.set(key, rows, now)
      offers.push(...rows)
    } catch {
      // Leave this source uncached so the next request can try again.
    }
  }
  return offers
}
