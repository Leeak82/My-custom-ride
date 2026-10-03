import { afterEach, describe, expect, it, vi } from "vitest"
import { demoBillingAllowed } from "@/lib/billing-mode"

afterEach(() => vi.unstubAllEnvs())

describe("demo billing", () => {
  it("disables free demo plan grants in production", () => {
    vi.stubEnv("NODE_ENV", "production")
    expect(demoBillingAllowed()).toBe(false)
  })
  it("keeps demo billing available to isolated tests and development", () => {
    vi.stubEnv("NODE_ENV", "test")
    expect(demoBillingAllowed()).toBe(true)
    vi.stubEnv("NODE_ENV", "development")
    expect(demoBillingAllowed()).toBe(true)
  })
})
