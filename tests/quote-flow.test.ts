import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { prisma } from "@/lib/db"
import { keepQuoteShop, quoteProblem, quoteShopOf, quoteSuccess, quoteTarget, quoteZip, toggleQuoteShop, type QuoteShop } from "@/lib/quote-flow"
import type { ShopHit } from "@/lib/shops/types"

const viewer = vi.hoisted(() => ({ deviceId: "", userId: "" }))
const mail = vi.hoisted(() => ({ sent: [] as Array<{ to: string; subject: string; text: string }> }))
vi.mock("@/lib/actor", () => ({
  getActor: async () => ({ deviceId: viewer.deviceId, user: viewer.userId ? { id: viewer.userId } : null, needsDeviceCookie: false }),
}))
// No real email leaves the test: the mock records what would have been sent.
vi.mock("@/lib/mail", async (load) => ({
  ...(await load<typeof import("@/lib/mail")>()),
  sendResend: async (input: { to: string; subject: string; text: string }) => {
    mail.sent.push(input)
    return "email" as const
  },
}))

import { POST } from "@/app/api/leads/route"

const PARTNER = "quote-flow-partner"
const AUSTIN_PARTNER = "quote-flow-austin"

function hit(id: string, name: string, partner = false): ShopHit {
  return { id, name, address: null, city: "Denver", zip: null, kinds: [], partner, source: partner ? "partner" : "overpass", mapsUrl: `https://maps.example/${id}`, category: "Repair", distanceMiles: 5.9 }
}

const contact = { name: "Ada Driver", email: "ada@example.com", phone: "", zip: "80202", car: "2024 Ram 1500" }

async function renderFor() {
  const deviceId = crypto.randomUUID()
  const user = await prisma.user.create({ data: { email: `quote-${deviceId}@example.com` } })
  await prisma.device.create({ data: { id: deviceId, userId: user.id } })
  const upload = await prisma.upload.create({ data: { deviceId, userId: user.id, path: "x", width: 640, height: 480, mime: "image/jpeg", kind: "exterior" } })
  const render = await prisma.render.create({ data: {
    deviceId, userId: user.id, uploadId: upload.id, category: "wrap", productId: "3m-2080-g12", label: "Wrap", optionLabel: "Gloss Black",
    optionsJson: "{}", prompt: "test", provider: "demo", model: "test", costUsd: 0, qaJson: "{}", attempts: 1, watermarked: false,
    photoKind: "exterior", imagePath: "x", displayPath: "x",
  } })
  viewer.deviceId = deviceId
  viewer.userId = user.id
  return render
}

async function post(body: Record<string, unknown>) {
  const response = await POST(new Request("https://example.com/api/leads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }))
  return { status: response.status, body: await response.json() }
}

describe("quote selection", () => {
  const saylors = quoteShopOf(hit("osm-1", "Saylors Auto Repair"))
  const other = quoteShopOf(hit("osm-2", "Lakes Body Shop"))

  it("selects any nearby shop, partner or not, and toggles it off on a second tap", () => {
    expect(saylors).toMatchObject({ id: "osm-1", name: "Saylors Auto Repair", partner: false })
    expect(toggleQuoteShop(null, saylors)).toEqual(saylors)
    expect(toggleQuoteShop(saylors, other)).toEqual(other)
    expect(toggleQuoteShop(saylors, saylors)).toBeNull()
  })

  it("keeps the pick only while the shop is still in the results", () => {
    expect(keepQuoteShop(saylors, [hit("osm-1", "Saylors Auto Repair"), hit("osm-3", "X")])?.id).toBe("osm-1")
    expect(keepQuoteShop(saylors, [hit("osm-3", "X")])).toBeNull()
    expect(keepQuoteShop(null, [hit("osm-1", "Saylors Auto Repair")])).toBeNull()
  })

  it("enables Get a quote only when a shop is picked and the contact is valid", () => {
    expect(quoteProblem(null, contact)).toBe("Tap a shop first.")
    expect(quoteProblem(saylors, contact)).toBeNull()
    expect(quoteProblem(saylors, { ...contact, name: "" })).toBe("Add your name.")
    expect(quoteProblem(saylors, { ...contact, email: "", phone: "" })).toBe("Add an email or a phone number.")
    expect(quoteProblem(saylors, { ...contact, email: "", phone: "303-555-0100" })).toBeNull()
    expect(quoteProblem(saylors, { ...contact, zip: "" })).toBe("Use a 5-digit ZIP or postal code.")
    expect(quoteProblem(saylors, { ...contact, zip: "M5V 2T6" })).toBeNull()
  })

  it("reuses the search ZIP or postal code and asks for one after a location search", () => {
    expect(quoteZip("80202")).toBe("80202")
    expect(quoteZip(" 80202-1234 ")).toBe("80202-1234")
    expect(quoteZip("m5v2t6")).toBe("M5V 2T6")
    expect(quoteZip("")).toBe("")
    expect(quoteZip("12")).toBe("")
  })

  it("targets a partner by slug and a directory shop by name, and only says Sent when it was emailed", () => {
    const partner: QuoteShop = { id: PARTNER, name: "Harbor Wraps", partner: true }
    expect(quoteTarget(partner)).toEqual({ shopSlug: PARTNER })
    expect(quoteTarget(saylors)).toEqual({ shopName: "Saylors Auto Repair" })
    expect(quoteSuccess("Saylors Auto Repair", true)).toBe("Sent to Saylors Auto Repair ✓")
    expect(quoteSuccess("Saylors Auto Repair", false)).toBe("Saved for Saylors Auto Repair ✓")
  })
})

describe("quote API", () => {
  const previousKey = process.env.RESEND_API_KEY
  beforeEach(async () => {
    mail.sent.length = 0
    await prisma.shop.upsert({
      where: { slug: PARTNER },
      update: { active: true },
      create: { slug: PARTNER, name: "Harbor Wraps", city: "Denver, CO", zip: "80203", accent: "#111111", tagline: "Real shop", categories: "wrap", notifyEmail: "harbor@example.com", active: true, demo: false },
    })
    await prisma.shop.upsert({
      where: { slug: AUSTIN_PARTNER },
      update: { active: true },
      create: { slug: AUSTIN_PARTNER, name: "Austin Wraps", city: "Austin, TX", zip: "78704", accent: "#111111", tagline: "Real shop", categories: "wrap", notifyEmail: "austin@example.com", active: true, demo: false },
    })
  })
  afterAll(async () => {
    await prisma.lead.deleteMany({ where: { OR: [{ shopSlug: { in: [PARTNER, AUSTIN_PARTNER] } }, { shopName: { not: null } }] } })
    await prisma.shop.deleteMany({ where: { slug: { in: [PARTNER, AUSTIN_PARTNER] } } })
    if (previousKey === undefined) delete process.env.RESEND_API_KEY
    else process.env.RESEND_API_KEY = previousKey
  })

  it("sends a partner quote by email and reports it as sent", async () => {
    const render = await renderFor()
    const { status, body } = await post({ ...contact, renderId: render.id, shopSlug: PARTNER, mods: [{ label: "3M 2080 Wrap", option: "Gloss Black" }] })
    expect(status).toBe(200)
    expect(body).toMatchObject({ delivered: true, shopName: "Harbor Wraps", notice: "Sent to Harbor Wraps." })
    expect(mail.sent).toHaveLength(1)
    expect(mail.sent[0].to).toBe("harbor@example.com")
    expect(mail.sent[0].text).toContain("Ada Driver")
    const lead = await prisma.lead.findUniqueOrThrow({ where: { id: body.lead.id } })
    expect(lead).toMatchObject({ shopSlug: PARTNER, shopName: null, status: "sent", zip: "80202", car: "2024 Ram 1500" })
  })

  it("saves a directory shop quote for that shop, emails no one, and never reroutes it to a partner", async () => {
    const render = await renderFor()
    const { status, body } = await post({ ...contact, zip: "78704", renderId: render.id, shopName: "Saylors Auto Repair" })
    expect(status).toBe(200)
    expect(body.delivered).toBe(false)
    expect(body.shopName).toBe("Saylors Auto Repair")
    expect(body.notice).toContain("isn't on My Custom Ride yet")
    expect(mail.sent).toHaveLength(0)
    const lead = await prisma.lead.findUniqueOrThrow({ where: { id: body.lead.id } })
    expect(lead).toMatchObject({ shopSlug: null, shopName: "Saylors Auto Repair", status: "saved", userId: viewer.userId })
  })

  it("returns clear errors for a bad request", async () => {
    const render = await renderFor()
    expect((await post({ ...contact, renderId: render.id, shopName: "Saylors", email: "", phone: "" })).body.error.message).toBe("Add an email or a phone number.")
    expect((await post({ ...contact, renderId: "missing", shopName: "Saylors" })).status).toBe(404)
    const inactive = await post({ ...contact, renderId: render.id, shopSlug: "no-such-shop" })
    expect(inactive.status).toBe(404)
    expect(inactive.body.error.message).toBe("That shop is not active.")
    expect(mail.sent).toHaveLength(0)
  })
})
