import { afterEach, describe, expect, it, vi } from "vitest"
import { deleteUserAccount } from "@/lib/account-delete"
import { prisma } from "@/lib/db"
import { openShop, publicInventory } from "@/lib/shop-inventory-db"
import { customerQuoteStatus, quoteForCustomer, respondToQuote, reviewShopSignup, shopIsApproved } from "@/lib/shop-quotes"

const createdUsers: string[] = []

afterEach(async () => {
  delete process.env.ADMIN_EMAILS
  vi.unstubAllGlobals()
  for (const id of createdUsers.splice(0)) {
    const still = await prisma.user.findUnique({ where: { id } })
    if (still) await deleteUserAccount(id)
  }
})

async function user(tag: string) {
  const row = await prisma.user.create({ data: { email: `${tag}-${crypto.randomUUID()}@example.com`, name: "Ada Lovelace" } })
  createdUsers.push(row.id)
  return row
}

describe("shop approvals and quotes", () => {
  it("treats a blank approval as already approved and a pending signup as private", () => {
    expect(shopIsApproved({ active: true, approvalStatus: null })).toBe(true)
    expect(shopIsApproved({ active: false, approvalStatus: "pending" })).toBe(false)
    expect(shopIsApproved({ active: true, approvalStatus: "rejected" })).toBe(false)
    expect(shopIsApproved({ active: true, approvalStatus: "approved" })).toBe(true)
  })

  it("keeps a new shop off the public list until an admin approves it", async () => {
    process.env.ADMIN_EMAILS = "admin@example.com"
    const owner = await user("shop-approval")
    const shop = await openShop(owner.id, {
      name: `Pending Shop ${owner.id.slice(0, 6)}`,
      city: "Austin",
      zip: "78704",
      notifyEmail: owner.email,
    })
    expect(shop.approvalStatus).toBe("pending")
    expect((await publicInventory({ slug: shop.slug })).shops).toEqual([])
    await expect(reviewShopSignup({ email: "nope@example.com", slug: shop.slug, decision: "approved" })).rejects.toMatchObject({
      status: 403,
    })
    const approved = await reviewShopSignup({ email: "Admin@example.com", slug: shop.slug, decision: "approved" })
    expect(approved.approvalStatus).toBe("approved")
    expect(approved.active).toBe(true)
    expect((await publicInventory({ slug: shop.slug })).shops[0]?.slug).toBe(shop.slug)
    const rejected = await reviewShopSignup({ email: "admin@example.com", slug: shop.slug, decision: "rejected" })
    expect(rejected.approvalStatus).toBe("rejected")
    expect(rejected.active).toBe(false)
    expect((await publicInventory({ slug: shop.slug })).shops).toEqual([])
  })

  it("lets an approved shop answer with price, notes, and ETA, and lets the customer see that status", async () => {
    process.env.ADMIN_EMAILS = "admin@example.com"
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)
    const owner = await user("quote-shop")
    const customer = await user("quote-customer")
    const deviceId = crypto.randomUUID()
    await prisma.device.create({ data: { id: deviceId, userId: customer.id } })
    const shop = await openShop(owner.id, {
      name: `Quote Shop ${owner.id.slice(0, 6)}`,
      city: "Austin",
      zip: "78704",
      notifyEmail: owner.email,
    })
    const upload = await prisma.upload.create({
      data: { deviceId, userId: customer.id, path: "pending", width: 32, height: 32, mime: "image/jpeg", kind: "exterior" },
    })
    const render = await prisma.render.create({
      data: {
        deviceId,
        userId: customer.id,
        uploadId: upload.id,
        category: "wheels",
        productId: "enkei-rpf1",
        label: "Enkei RPF1",
        optionLabel: "Gold",
        optionsJson: "{}",
        prompt: "test",
        provider: "demo",
        model: "demo",
        costUsd: 0,
        qaJson: "{}",
        attempts: 1,
        watermarked: false,
        imagePath: "pending",
        displayPath: "pending",
        photoKind: "exterior",
      },
    })
    const lead = await prisma.lead.create({
      data: {
        userId: customer.id,
        shopSlug: shop.slug,
        name: "Ada Lovelace",
        email: customer.email,
        phone: "5125550100",
        zip: "78704",
        car: "2018 Honda Civic",
        modsJson: "[]",
        renderId: render.id,
        status: "requested",
      },
    })
    await expect(
      respondToQuote({
        userId: owner.id,
        leadId: lead.id,
        price: "1250.50",
        notes: "Wheels in stock.",
        eta: "3 days",
      }),
    ).rejects.toMatchObject({ code: "shop_required" })
    await reviewShopSignup({ email: "admin@example.com", slug: shop.slug, decision: "approved" })
    const quote = await respondToQuote({
      userId: owner.id,
      leadId: lead.id,
      price: "1250.50",
      notes: "Wheels in stock.",
      eta: "3 days",
    })
    expect(quote.priceCents).toBe(125050)
    expect(quote.eta).toBe("3 days")
    const seen = await quoteForCustomer({ leadId: lead.id, deviceId, userId: customer.id })
    expect(seen.quote?.priceLabel).toBe("$1250.50")
    expect(seen.quote?.notes).toBe("Wheels in stock.")
    expect(customerQuoteStatus(seen).label).toBe("Quote ready")
    expect(JSON.stringify(seen)).not.toMatch(/5125550100/)
    expect(fetchMock).not.toHaveBeenCalled()
    await expect(quoteForCustomer({ leadId: lead.id, deviceId: crypto.randomUUID(), userId: null })).rejects.toMatchObject({
      status: 404,
    })
  })
})
