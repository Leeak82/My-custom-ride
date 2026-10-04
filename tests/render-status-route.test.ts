import { beforeEach, describe, expect, it } from "vitest"
import { GET } from "@/app/api/render-status/route"
import { getRenderStatus, markRenderProviderUnavailable, markRenderSuccessful, noteRenderResult, RENDER_DEGRADED_MESSAGE } from "@/lib/ai/render-status"

describe("GET /api/render-status", () => {
  beforeEach(() => markRenderSuccessful())

  it("returns degraded status without secrets and caches for 30 seconds", async () => {
    markRenderProviderUnavailable()
    const response = await GET()
    expect(response.headers.get("cache-control")).toContain("max-age=30")
    expect(await response.json()).toEqual({ status: "degraded", message: RENDER_DEGRADED_MESSAGE })
  })

  it("returns to ok after ten minutes", () => {
    const now = 1_000_000
    markRenderProviderUnavailable(now)
    expect(getRenderStatus(now + 10 * 60 * 1000 + 1).status).toBe("ok")
  })

  it("successful provider output clears degraded", () => {
    markRenderProviderUnavailable()
    markRenderSuccessful()
    expect(getRenderStatus().status).toBe("ok")
  })

  it("cache-hit render does not clear degraded", () => {
    markRenderProviderUnavailable()
    noteRenderResult(false)
    expect(getRenderStatus().status).toBe("degraded")
  })
})
