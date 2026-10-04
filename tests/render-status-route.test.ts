import { beforeEach, describe, expect, it } from "vitest"
import { GET } from "@/app/api/render-status/route"
import { markRenderProviderUnavailable, markRenderSuccessful, RENDER_DEGRADED_MESSAGE } from "@/lib/ai/render-status"

describe("GET /api/render-status", () => {
  beforeEach(() => markRenderSuccessful())

  it("returns degraded status without secrets and caches for 30 seconds", async () => {
    markRenderProviderUnavailable()
    const response = await GET()
    expect(response.headers.get("cache-control")).toContain("max-age=30")
    expect(await response.json()).toEqual({ status: "degraded", message: RENDER_DEGRADED_MESSAGE })
  })
})
