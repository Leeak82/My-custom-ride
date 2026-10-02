import { describe, expect, it } from "vitest"
import { circuitFailure, circuitOpen, circuitSuccess, resetCircuits } from "@/lib/shops/breaker"
import { createBoundedCache } from "@/lib/shops/cache"
import { GEOCODE_TIMEOUT_MS } from "@/lib/shops/geocode"
import { sanitizeError } from "@/lib/shops/log"
import { mapPool, settleAll } from "@/lib/shops/pool"

describe("shop search guards", () => {
  it("evicts expired entries and the oldest entries past the cap", () => {
    let clock = 1_000
    const cache = createBoundedCache<string | null>({
      max: 2,
      ttlMs: 100,
      missTtlMs: 30,
      isMiss: (value) => value == null,
      now: () => clock,
    })
    cache.set("a", "one")
    cache.set("b", "two")
    expect(cache.get("a")).toBe("one")
    cache.set("c", "three")
    expect(cache.get("b")).toBeUndefined()
    expect(cache.get("a")).toBe("one")
    expect(cache.size()).toBe(2)

    cache.set("miss", null)
    clock += 40
    expect(cache.get("miss")).toBeUndefined()
    clock += 100
    expect(cache.get("a")).toBeUndefined()
    expect(cache.size()).toBeLessThanOrEqual(2)
  })

  it("opens a geocoder circuit after repeated failures", () => {
    resetCircuits()
    expect(circuitOpen("zippopotam")).toBe(false)
    circuitFailure("zippopotam")
    circuitFailure("zippopotam")
    expect(circuitOpen("zippopotam")).toBe(false)
    circuitFailure("zippopotam")
    expect(circuitOpen("zippopotam")).toBe(true)
    circuitSuccess("zippopotam")
    expect(circuitOpen("zippopotam")).toBe(false)
    expect(GEOCODE_TIMEOUT_MS).toBeLessThanOrEqual(4_000)
  })

  it("strips API keys and keyed URLs from errors", () => {
    const keyed = "https://maps.googleapis.com/maps/api/place/textsearch/json?query=shop&key=AIzaSySECRETSECRETSECRET"
    const message = sanitizeError(new Error(`request failed ${keyed}`))
    expect(message).toContain("[redacted-url]")
    expect(message).not.toContain("AIza")
    expect(message).not.toContain("SECRET")
    expect(message).not.toContain("maps.googleapis.com")
    expect(sanitizeError(new Error("api_key=AIzaSySECRETSECRETSECRET"))).not.toContain("AIza")
    expect(sanitizeError(new Error("Google Places returned 403"))).toBe("Google Places returned 403")
  })

  it("keeps successful queries when one lookup fails", async () => {
    const pages = await settleAll<string[]>([
      Promise.resolve(["a"]),
      Promise.reject(new Error("https://example.test/?key=secret-token")),
      Promise.resolve(["b"]),
    ])
    expect(pages.flat()).toEqual(["a", "b"])

    let current = 0
    let peak = 0
    await mapPool([1, 2, 3, 4, 5, 6], 4, async () => {
      current += 1
      peak = Math.max(peak, current)
      await new Promise((resolve) => setTimeout(resolve, 20))
      current -= 1
    })
    expect(peak).toBeLessThanOrEqual(4)
    expect(peak).toBeGreaterThan(1)
  })
})
