import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }))
import { UpgradeCard, startPlanCheckout } from "@/components/studio/upgrade-card"
import { freeRendersLeftLabel, justUsedLastFreeRender, upgradeOfferFor } from "@/lib/upgrade-offer"

const free = (left: number) => ({ signedIn: true, unlimited: false, planId: null, introRemaining: left, rendersRemaining: left })
const guest = { signedIn: false, unlimited: false, planId: null, introRemaining: 0, rendersRemaining: 0 }
const paid = (left: number) => ({ signedIn: true, unlimited: false, planId: "driver", introRemaining: 0, rendersRemaining: left })
const unlimited = { signedIn: true, unlimited: true, planId: null, introRemaining: 0, rendersRemaining: Number.MAX_SAFE_INTEGER }

describe("when the upgrade card appears", () => {
  it("guest: never the upgrade card; out of renders goes to the existing sign-in step", () => {
    expect(upgradeOfferFor(guest, "last_render")).toBeNull()
    expect(upgradeOfferFor(guest, "out_of_renders")).toEqual({ kind: "sign_in" })
    expect(justUsedLastFreeRender(null, guest)).toBe(false)
    expect(freeRendersLeftLabel(guest)).toBeNull()
  })

  it("free with renders left: no card, shows the count", () => {
    expect(justUsedLastFreeRender(free(3), free(2))).toBe(false)
    expect(upgradeOfferFor(free(2), "out_of_renders")).toBeNull()
    expect(freeRendersLeftLabel(free(2))).toBe("2 free renders left")
    expect(freeRendersLeftLabel(free(1))).toBe("1 free render left")
  })

  it("free on the last render: card right after it succeeds, once", () => {
    expect(justUsedLastFreeRender(free(1), free(0))).toBe(true)
    // A later free stacked mod on the same build does not show it again.
    expect(justUsedLastFreeRender(free(0), free(0))).toBe(false)
    expect(freeRendersLeftLabel(free(0))).toBe("0 free renders left")
  })

  it("free and out of renders: card when tapping Render", () => {
    expect(upgradeOfferFor(free(0), "out_of_renders")).toEqual({ kind: "upgrade", moment: "out_of_renders" })
  })

  it("paid and UNLIMITED_RENDER_EMAILS users never see it or the counter", () => {
    for (const credits of [paid(0), paid(50), unlimited]) {
      expect(upgradeOfferFor(credits, "out_of_renders")).toBeNull()
      expect(upgradeOfferFor(credits, "last_render")).toBeNull()
      expect(justUsedLastFreeRender(paid(1), credits)).toBe(false)
      expect(freeRendersLeftLabel(credits)).toBeNull()
    }
  })
})

describe("upgrade card", () => {
  it("shows their before/after, existing plan prices, one checkout button and Maybe later", () => {
    const html = renderToStaticMarkup(createElement(UpgradeCard, { moment: "last_render", render: { beforeUrl: "/api/uploads/u1", imageUrl: "/api/media/r1" }, onLater: () => undefined }))
    expect(html).toContain('src="/api/uploads/u1"')
    expect(html).toContain('src="/api/media/r1"')
    expect(html).toContain("$9.99/mo")
    expect(html).toContain("$19.99/mo")
    expect(html).toContain("Get Driver · $9.99/mo")
    expect(html).toContain("Maybe later")
    expect(html).toContain("#C6FF00")
  })

  it("starts the existing Stripe checkout for the Driver monthly plan", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ url: "https://checkout.stripe.com/c/pay/x" }), { status: 200 }))
    vi.stubGlobal("fetch", fetchMock)
    expect(await startPlanCheckout("driver")).toEqual({ stripeUrl: "https://checkout.stripe.com/c/pay/x" })
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ planId: "driver", interval: "month" })
    vi.unstubAllGlobals()
  })
})
