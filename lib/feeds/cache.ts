import { readEnv } from "@/lib/ai/providers"
import { FEED_DAY_MS, type FeedOffer } from "@/lib/feeds/types"

export type FeedCache = {
  get(key: string, now: number): FeedOffer[] | null
  set(key: string, offers: FeedOffer[], now: number): void
}

type Entry = { at: number; offers: FeedOffer[] }

export function memoryFeedCache(): FeedCache {
  const rows = new Map<string, Entry>()
  return {
    get(key, now) {
      const entry = rows.get(key)
      if (!entry) return null
      if (now - entry.at >= FEED_DAY_MS) return null
      return entry.offers
    },
    set(key, offers, now) {
      rows.set(key, { at: now, offers })
    },
  }
}

const processCache = memoryFeedCache()

/** In-process daily cache. A restart fetches again; a hit inside 24 hours does not. */
export function defaultFeedCache(): FeedCache {
  return processCache
}

export function feedCacheKey(source: string, category: string) {
  return `${source}:${category}:${readEnv("APP_URL") || "local"}`
}
