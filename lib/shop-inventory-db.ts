import fs from "fs"
import nodePath from "node:path"
import sharp from "sharp"
import { prisma } from "@/lib/db"
import { ensureReady } from "@/lib/bootstrap"
import { equalsFold } from "@/lib/database-url"
import { inventoryPhotoPath } from "@/lib/paths"
import { JobError } from "@/lib/render-job"
import {
  itemKey,
  parseInventoryCsv,
  parseItemDraft,
  slugifyShopName,
  toInventoryDto,
  type InventoryItemDto,
  type ItemDraft,
} from "@/lib/shop-inventory"

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function removeFile(file: string | null | undefined) {
  if (!file) return
  fs.rmSync(file, { force: true })
}

async function ownerShop(userId: string) {
  await ensureReady()
  const shop = await prisma.shop.findUnique({ where: { ownerUserId: userId } })
  if (!shop || shop.approvalStatus === "rejected") {
    throw new JobError(
      403,
      "shop_required",
      shop?.approvalStatus === "rejected" ? "This shop was not approved." : "Open a shop on this account before adding parts.",
    )
  }
  return shop
}

export async function shopForUser(userId: string) {
  await ensureReady()
  const shop = await prisma.shop.findUnique({ where: { ownerUserId: userId } })
  if (!shop) return null
  const items = await listItems(shop.slug)
  return {
    shop: {
      slug: shop.slug,
      name: shop.name,
      city: shop.city,
      zip: shop.zip,
      notifyEmail: shop.notifyEmail,
      approvalStatus: shop.approvalStatus,
      active: shop.active,
    },
    items,
  }
}

async function listItems(slug: string) {
  const rows = await prisma.shopInventoryItem.findMany({
    where: { shopSlug: slug },
    orderBy: [{ category: "asc" }, { brand: "asc" }, { model: "asc" }],
  })
  return rows.flatMap((row) => {
    const dto = toInventoryDto(row)
    return dto ? [dto] : []
  })
}

export async function openShop(userId: string, input: { name?: string; city?: string; zip?: string; notifyEmail?: string }) {
  await ensureReady()
  const existing = await prisma.shop.findUnique({ where: { ownerUserId: userId } })
  if (existing) throw new JobError(409, "shop_exists", "This account already has a shop.")
  const name = (input.name ?? "").trim().slice(0, 80)
  const city = (input.city ?? "").trim().slice(0, 80)
  const zip = (input.zip ?? "").trim()
  const notifyEmail = (input.notifyEmail ?? "").trim().slice(0, 120)
  if (name.length < 2) throw new JobError(400, "bad_shop", "Add the shop name.")
  if (city.length < 2) throw new JobError(400, "bad_shop", "Add the city.")
  if (!/^\d{5}$/.test(zip)) throw new JobError(400, "bad_shop", "Use a 5-digit ZIP code.")
  if (!EMAIL.test(notifyEmail)) throw new JobError(400, "bad_shop", "Add the shop email for quote requests.")
  const slug = await uniqueSlug(name)
  const shop = await prisma.shop.create({
    data: {
      slug,
      name,
      city,
      zip,
      accent: "#c6ff00",
      tagline: "Parts this shop carries.",
      categories: "wheels,tint,wrap",
      notifyEmail,
      active: false,
      approvalStatus: "pending",
      ownerUserId: userId,
    },
  })
  return {
    slug: shop.slug,
    name: shop.name,
    city: shop.city,
    zip: shop.zip,
    notifyEmail: shop.notifyEmail,
    approvalStatus: shop.approvalStatus,
    active: shop.active,
  }
}

async function uniqueSlug(name: string) {
  const base = slugifyShopName(name)
  for (let i = 0; i < 20; i += 1) {
    const slug = i === 0 ? base : `${base}-${i + 1}`
    const taken = await prisma.shop.findUnique({ where: { slug } })
    if (!taken) return slug
  }
  return `${base}-${crypto.randomUUID().slice(0, 8)}`
}

async function rememberCategory(slug: string, categories: string, category: string) {
  const list = categories.split(",").map((item) => item.trim()).filter(Boolean)
  if (list.includes(category)) return
  await prisma.shop.update({ where: { slug }, data: { categories: [...list, category].join(",") } })
}

export async function createInventoryItem(userId: string, input: Parameters<typeof parseItemDraft>[0]) {
  const shop = await ownerShop(userId)
  const parsed = parseItemDraft(input)
  if (!parsed.ok) throw new JobError(400, "bad_item", parsed.message)
  const count = await prisma.shopInventoryItem.count({ where: { shopSlug: shop.slug } })
  if (count >= 200) throw new JobError(400, "inventory_full", "This shop already has 200 parts. Remove one before adding another.")
  const row = await prisma.shopInventoryItem.create({ data: { shopSlug: shop.slug, ...parsed.item } })
  await rememberCategory(shop.slug, shop.categories, parsed.item.category)
  const dto = toInventoryDto(row)
  if (!dto) throw new JobError(400, "bad_item", "That part could not be saved.")
  return dto
}

export async function updateInventoryItem(userId: string, id: string, input: Parameters<typeof parseItemDraft>[0] & { inStock?: boolean }) {
  const shop = await ownerShop(userId)
  const current = await prisma.shopInventoryItem.findFirst({ where: { id, shopSlug: shop.slug } })
  if (!current) throw new JobError(404, "missing_item", "That part is not on this shop.")
  const onlyStock = input.inStock !== undefined && input.category === undefined && input.brand === undefined && input.model === undefined
  if (onlyStock) {
    const row = await prisma.shopInventoryItem.update({ where: { id: current.id }, data: { inStock: Boolean(input.inStock) } })
    const dto = toInventoryDto(row)
    if (!dto) throw new JobError(400, "bad_item", "That part could not be saved.")
    return dto
  }
  const parsed = parseItemDraft({
    category: input.category ?? current.category,
    brand: input.brand ?? current.brand,
    model: input.model ?? current.model,
    finish: input.finish ?? current.finish,
    size: input.size ?? current.size,
    price: input.price ?? (current.priceCents == null ? "" : (current.priceCents / 100).toFixed(2)),
    priceMin: input.priceMin ?? (current.priceMinCents == null ? "" : (current.priceMinCents / 100).toFixed(2)),
    priceMax: input.priceMax ?? (current.priceMaxCents == null ? "" : (current.priceMaxCents / 100).toFixed(2)),
    installPrice: input.installPrice ?? (current.installCents == null ? "" : (current.installCents / 100).toFixed(2)),
    inStock: input.inStock ?? current.inStock,
  })
  if (!parsed.ok) throw new JobError(400, "bad_item", parsed.message)
  const row = await prisma.shopInventoryItem.update({ where: { id: current.id }, data: parsed.item })
  await rememberCategory(shop.slug, shop.categories, parsed.item.category)
  const dto = toInventoryDto(row)
  if (!dto) throw new JobError(400, "bad_item", "That part could not be saved.")
  return dto
}

export async function deleteInventoryItem(userId: string, id: string) {
  const shop = await ownerShop(userId)
  const current = await prisma.shopInventoryItem.findFirst({ where: { id, shopSlug: shop.slug } })
  if (!current) throw new JobError(404, "missing_item", "That part is not on this shop.")
  removeFile(current.photoPath)
  await prisma.shopInventoryItem.delete({ where: { id: current.id } })
  return { ok: true as const }
}

export async function attachInventoryPhoto(userId: string, id: string, bytes: Buffer, attested: boolean) {
  if (!attested) throw new JobError(400, "photo_rights", "Confirm you own this photo before uploading it.")
  const shop = await ownerShop(userId)
  const current = await prisma.shopInventoryItem.findFirst({ where: { id, shopSlug: shop.slug } })
  if (!current) throw new JobError(404, "missing_item", "That part is not on this shop.")
  if (bytes.length > 8 * 1024 * 1024) throw new JobError(400, "bad_photo", "Keep the photo under 8 MB.")
  let jpeg: Buffer
  try {
    const image = sharp(bytes, { failOn: "none" }).rotate()
    const meta = await image.metadata()
    if (!meta.width || !meta.height || meta.width < 64 || meta.height < 64) {
      throw new Error("Use a photo at least 64 pixels on each side.")
    }
    jpeg = await image.resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer()
  } catch (error) {
    throw new JobError(400, "bad_photo", error instanceof Error ? error.message : "Could not read that photo.")
  }
  const path = inventoryPhotoPath(current.id)
  try {
    fs.mkdirSync(nodePath.dirname(path), { recursive: true })
    fs.writeFileSync(path, jpeg)
  } catch {
    // The database copy is the durable photo.
  }
  const row = await prisma.shopInventoryItem.update({
    where: { id: current.id },
    data: { photoPath: path, photoBytes: new Uint8Array(jpeg), attestedAt: new Date() },
  })
  const dto = toInventoryDto(row)
  if (!dto) throw new JobError(400, "bad_item", "That part could not be saved.")
  return dto
}

export async function importInventoryCsv(userId: string, text: string) {
  if (text.length > 256 * 1024) throw new JobError(400, "bad_csv", "Keep the CSV under 256 KB.")
  const shop = await ownerShop(userId)
  const parsed = parseInventoryCsv(text)
  if (!parsed.items.length) {
    throw new JobError(400, "bad_csv", parsed.errors[0]?.message || "No parts were found in that file.")
  }
  const existing = await prisma.shopInventoryItem.findMany({ where: { shopSlug: shop.slug } })
  const byKey = new Map(existing.map((row) => [itemKey(row), row]))
  let added = 0
  let updated = 0
  for (const item of parsed.items) {
    const key = itemKey(item)
    const current = byKey.get(key)
    if (current) {
      await prisma.shopInventoryItem.update({ where: { id: current.id }, data: item })
      updated += 1
    } else {
      if (existing.length + added >= 200) {
        parsed.errors.push({ row: 0, message: "Stopped at 200 parts." })
        break
      }
      const row = await prisma.shopInventoryItem.create({ data: { shopSlug: shop.slug, ...item } })
      byKey.set(key, row)
      added += 1
    }
    await rememberCategory(shop.slug, shop.categories, item.category)
    shop.categories = (await prisma.shop.findUnique({ where: { slug: shop.slug } }))?.categories ?? shop.categories
  }
  return { added, updated, errors: parsed.errors.slice(0, 20), items: await listItems(shop.slug) }
}

export async function publicInventory(input: { slug?: string | null; zip?: string | null }) {
  await ensureReady()
  const slug = input.slug?.trim()
  if (slug) {
    const shop = await prisma.shop.findFirst({ where: { slug: equalsFold(slug), active: true } })
    if (!shop) return { shops: [] as PublicShop[] }
    return { shops: [await publicShop(shop)] }
  }
  const zip = (input.zip ?? "").trim().slice(0, 5)
  if (!/^\d{5}$/.test(zip)) return { shops: [] as PublicShop[] }
  const shops = await prisma.shop.findMany({ where: { active: true, zip }, orderBy: { name: "asc" } })
  return { shops: await Promise.all(shops.map((shop) => publicShop(shop))) }
}

type PublicShop = { slug: string; name: string; city: string; zip: string; items: InventoryItemDto[] }

async function publicShop(shop: { slug: string; name: string; city: string; zip: string }): Promise<PublicShop> {
  return { slug: shop.slug, name: shop.name, city: shop.city, zip: shop.zip, items: await listItems(shop.slug) }
}

export async function inventoryPhoto(id: string) {
  await ensureReady()
  const row = await prisma.shopInventoryItem.findUnique({
    where: { id },
    select: { photoPath: true, photoBytes: true, attestedAt: true },
  })
  if (!row?.attestedAt) return null
  if (row.photoBytes?.byteLength) return Buffer.from(row.photoBytes)
  if (!row.photoPath || !fs.existsSync(row.photoPath)) return null
  return fs.readFileSync(row.photoPath)
}

export type { ItemDraft }
