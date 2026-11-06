import fs from "fs"
import sharp from "sharp"
import { afterEach, describe, expect, it, vi } from "vitest"
import { deleteUserAccount } from "@/lib/account-delete"
import { prisma } from "@/lib/db"
import { formatQuoteMods, validateLead } from "@/lib/leads"
import { JobError } from "@/lib/render-job"
import {
  attachInventoryPhoto,
  createInventoryItem,
  deleteInventoryItem,
  importInventoryCsv,
  openShop,
  publicInventory,
  updateInventoryItem,
} from "@/lib/shop-inventory-db"
import { reviewShopSignup } from "@/lib/shop-quotes"
import {
  INVENTORY_TEMPLATE,
  buildShopMenu,
  matchCatalogProduct,
  parseInventoryCsv,
  quoteLines,
} from "@/lib/shop-inventory"

const createdUsers: string[] = []

afterEach(async () => {
  delete process.env.ADMIN_EMAILS
  for (const id of createdUsers.splice(0)) {
    const still = await prisma.user.findUnique({ where: { id } })
    if (still) await deleteUserAccount(id)
  }
})

async function user(tag: string) {
  const row = await prisma.user.create({ data: { email: `${tag}-${crypto.randomUUID()}@example.com` } })
  createdUsers.push(row.id)
  return row
}

describe("shop inventory matching", () => {
  it("badges a catalog wheel and keeps a shop-only part separate", () => {
    expect(matchCatalogProduct({ category: "wheels", brand: "RAYS", model: "Volk Racing CE28N" })?.id).toBe("rays-ce28n")
    expect(matchCatalogProduct({ category: "wheels", brand: "RAYS", model: "CE28N" })?.id).toBe("rays-ce28n")
    expect(matchCatalogProduct({ category: "wheels", brand: "Bayline", model: "House Mesh" })).toBeNull()
    const menu = buildShopMenu("Bayline Wheels", [
      {
        id: "stocked",
        category: "wheels",
        categoryLabel: "Wheels",
        brand: "RAYS",
        model: "Volk Racing CE28N",
        finish: "Black",
        size: "18x8.5",
        priceCents: 24900,
        priceMinCents: null,
        priceMaxCents: null,
        installCents: 7500,
        priceLabel: "$249.00",
        installLabel: "Install $75.00",
        inStock: true,
        photoUrl: null,
      },
      {
        id: "house",
        category: "wheels",
        categoryLabel: "Wheels",
        brand: "Bayline",
        model: "House Mesh",
        finish: "Gloss Black",
        size: "18x8.5",
        priceCents: null,
        priceMinCents: 18000,
        priceMaxCents: 24000,
        installCents: 9900,
        priceLabel: "$180.00–$240.00",
        installLabel: "Install $99.00",
        inStock: true,
        photoUrl: "/api/shops/inventory/house/photo",
      },
    ])
    expect(menu.byProductId["rays-ce28n"]?.inStock).toBe(true)
    expect(menu.extras.map((item) => item.model)).toEqual(["House Mesh"])
    expect(menu.extras[0]?.shopName).toBe("Bayline Wheels")
    expect(menu.extras[0]?.id).toBe("shopitem-house")
  })

  it("reads the CSV template, a price range, and skips a broken row", () => {
    const parsed = parseInventoryCsv(INVENTORY_TEMPLATE)
    expect(parsed.errors).toEqual([])
    expect(parsed.items[0]?.priceCents).toBe(24900)
    expect(parsed.items[0]?.installCents).toBe(7500)
    expect(parsed.items[1]?.priceMinCents).toBe(18000)
    expect(parsed.items[1]?.priceMaxCents).toBe(24000)
    const broken = parseInventoryCsv("category,brand,model,price\nwheels,RAYS,CE28N,nope\n")
    expect(broken.items).toHaveLength(0)
    expect(broken.errors[0]?.message).toMatch(/249\.00/)
  })

  it("puts shop inventory on the quote line", () => {
    const lines = quoteLines({
      rendered: [{ productId: "rays-ce28n", label: "RAYS Volk Racing CE28N", option: "Black" }],
      build: [
        { productId: "rays-ce28n", label: "RAYS Volk Racing CE28N", option: "Black" },
        { productId: "", label: "Bayline House Mesh", option: "Gloss Black", shopItemId: "house", shopName: "Bayline Wheels" },
      ],
    })
    expect(lines[1]).toMatchObject({ shopItemId: "house", fromShop: "Bayline Wheels" })
    const lead = validateLead({
      name: "Ada",
      email: "ada@example.com",
      zip: "78704",
      car: "2014 Ford Escape",
      renderId: "render",
      mods: lines,
    })
    expect(lead.ok && lead.data.mods[1]?.fromShop).toBe("Bayline Wheels")
    expect(formatQuoteMods(JSON.stringify(lines))).toContain("From Bayline Wheels")
  })
})

describe("shop inventory records", () => {
  it("stores parts for the owner, imports a CSV, and refuses a photo without the attestation", async () => {
    const owner = await user("shop")
    const other = await user("other-shop")
    const shop = await openShop(owner.id, {
      name: "Bayline Wheels",
      city: "Austin",
      zip: "78704",
      notifyEmail: owner.email,
    })
    expect(shop.slug).toBe("bayline-wheels")
    expect(shop.approvalStatus).toBe("pending")
    expect((await publicInventory({ slug: shop.slug })).shops).toEqual([])
    process.env.ADMIN_EMAILS = "admin@example.com"
    await reviewShopSignup({ email: "admin@example.com", slug: shop.slug, decision: "approved" })
    const item = await createInventoryItem(owner.id, {
      category: "wheels",
      brand: "Bayline",
      model: "House Mesh",
      finish: "Gloss Black",
      size: "18x8.5",
      priceMin: "180.00",
      priceMax: "240.00",
      installPrice: "99",
      inStock: true,
    })
    expect(item.priceLabel).toBe("$180.00–$240.00")
    expect(item.installLabel).toBe("Install $99.00")
    const listed = await publicInventory({ slug: shop.slug })
    expect(listed.shops[0]?.items.map((row) => row.model)).toEqual(["House Mesh"])
    const byZip = await publicInventory({ zip: "78704" })
    expect(byZip.shops.some((row) => row.slug === shop.slug)).toBe(true)

    await expect(updateInventoryItem(other.id, item.id, { inStock: false })).rejects.toMatchObject({
      status: 403,
      code: "shop_required",
    })
    const stocked = await updateInventoryItem(owner.id, item.id, { inStock: false })
    expect(stocked.inStock).toBe(false)

    const jpeg = await sharp({
      create: { width: 80, height: 80, channels: 3, background: { r: 20, g: 20, b: 20 } },
    })
      .jpeg()
      .toBuffer()
    await expect(attachInventoryPhoto(owner.id, item.id, jpeg, false)).rejects.toBeInstanceOf(JobError)
    const withPhoto = await attachInventoryPhoto(owner.id, item.id, jpeg, true)
    expect(withPhoto.photoUrl).toBe(`/api/shops/inventory/${item.id}/photo`)
    const saved = await prisma.shopInventoryItem.findUnique({ where: { id: item.id } })
    expect(saved?.attestedAt).toBeTruthy()
    expect(saved?.photoPath && fs.existsSync(saved.photoPath)).toBe(true)

    const imported = await importInventoryCsv(
      owner.id,
      "category,brand,model,finish,size,price,price_min,price_max,install_price,in_stock\nwheels,RAYS,Volk Racing CE28N,Black,18x8.5,249.00,,,75.00,yes\n",
    )
    expect(imported.added).toBe(1)
    const again = await importInventoryCsv(
      owner.id,
      "category,brand,model,finish,size,price,price_min,price_max,install_price,in_stock\nwheels,RAYS,Volk Racing CE28N,Black,18x8.5,259.00,,,80.00,no\n",
    )
    expect(again.updated).toBe(1)
    expect(again.added).toBe(0)
    const rays = again.items.find((row) => row.model === "Volk Racing CE28N")
    expect(rays?.priceCents).toBe(25900)
    expect(rays?.inStock).toBe(false)

    await deleteInventoryItem(owner.id, item.id)
    expect(await prisma.shopInventoryItem.findUnique({ where: { id: item.id } })).toBeNull()
  })
})

vi.mock("@/lib/actor", () => ({
  getActor: async () => ({
    deviceId: "22222222-2222-4222-8222-222222222222",
    user: null,
    needsDeviceCookie: false,
  }),
}))

describe("signed-out shop inventory", () => {
  it("returns 401 before a part can be saved", async () => {
    const { POST } = await import("@/app/api/shops/inventory/route")
    const response = await POST(
      new Request("http://localhost/api/shops/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: "wheels", brand: "Bayline", model: "House Mesh" }),
      }),
    )
    expect(response.status).toBe(401)
    expect((await response.json()).error.code).toBe("auth_required")
  })
})
