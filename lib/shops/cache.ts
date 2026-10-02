type Entry<T> = { at: number; value: T }

/** Insertion-ordered map: oldest key is first. get() moves a live entry to the end. */
export function createBoundedCache<T>(options: {
  max: number
  ttlMs: number
  missTtlMs?: number
  isMiss?: (value: T) => boolean
  now?: () => number
}) {
  const map = new Map<string, Entry<T>>()
  const now = () => options.now?.() ?? Date.now()
  const miss = options.isMiss ?? (() => false)

  function ttl(value: T) {
    return miss(value) ? (options.missTtlMs ?? options.ttlMs) : options.ttlMs
  }

  function expired(entry: Entry<T>, at: number) {
    return at - entry.at >= ttl(entry.value)
  }

  function evict() {
    const at = now()
    for (const [key, entry] of map) {
      if (expired(entry, at)) map.delete(key)
    }
    while (map.size > options.max) {
      const oldest = map.keys().next().value
      if (oldest === undefined) break
      map.delete(oldest)
    }
  }

  return {
    get(key: string): T | undefined {
      const entry = map.get(key)
      if (!entry) return undefined
      if (expired(entry, now())) {
        map.delete(key)
        evict()
        return undefined
      }
      map.delete(key)
      map.set(key, entry)
      return entry.value
    },
    set(key: string, value: T) {
      if (map.has(key)) map.delete(key)
      map.set(key, { at: now(), value })
      evict()
    },
    size() {
      return map.size
    },
  }
}
