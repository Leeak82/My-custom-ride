import { catalog, type CategoryId, type Product } from "@/lib/catalog"

export const INVENTORY_TEMPLATE = [
  "category,brand,model,finish,size,price,price_min,price_max,install_price,in_stock",
  "wheels,Example Brand,Example Model,Black,18x8.5,249.00,,,75.00,yes",
  "tint,Example Film,Ceramic,20%,,,180.00,240.00,99.00,yes",
].join("\n") + "\n"

export type InventoryItemDto = {
  id: string
  category: CategoryId
  categoryLabel: string
  brand: string
  model: string
  finish: string
  size: string
  priceCents: number | null
  priceMinCents: number | null
  priceMaxCents: number | null
  installCents: number | null
  priceLabel: string
  installLabel: string | null
  inStock: boolean
  photoUrl: string | null
}

export type ItemDraft = {
  category: CategoryId
  brand: string
  model: string
  finish: string
  size: string
  priceCents: number | null
  priceMinCents: number | null
  priceMaxCents: number | null
  installCents: number | null
  inStock: boolean
}

export type ShopMenu = {
  shopName: string
  byProductId: Record<string, { inStock: boolean }>
  extras: Product[]
}

export type QuoteLine = {
  productId?: string
  label: string
  option?: string
  shopItemId?: string
  fromShop?: string
}

const CATEGORY_IDS = new Set(catalog.categories.map((category) => category.id))

export function isCategoryId(value: string): value is CategoryId {
  return CATEGORY_IDS.has(value as CategoryId)
}

export function categoryLabel(id: string) {
  return catalog.categories.find((category) => category.id === id)?.label ?? id
}

export function formatCents(cents: number) {
  return `$${(cents / 100).toFixed(2)}`
}

export function dollarsToCents(raw: string): { ok: true; cents: number | null } | { ok: false; message: string } {
  const cleaned = raw.trim().replace(/[$,\s]/g, "")
  if (!cleaned) return { ok: true, cents: null }
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return { ok: false, message: "Use a price like 249.00." }
  const cents = Math.round(Number(cleaned) * 100)
  if (cents > 10_000_000) return { ok: false, message: "Keep each price under $100,000." }
  return { ok: true, cents }
}

export function parseInStock(raw: string | boolean | undefined, fallback = true) {
  if (typeof raw === "boolean") return raw
  const value = (raw ?? "").trim().toLowerCase()
  if (!value) return fallback
  if (["yes", "true", "1", "y", "in", "in stock"].includes(value)) return true
  if (["no", "false", "0", "n", "out", "out of stock"].includes(value)) return false
  return fallback
}

export function priceLabel(item: { priceCents: number | null; priceMinCents: number | null; priceMaxCents: number | null }) {
  if (item.priceCents != null) return formatCents(item.priceCents)
  if (item.priceMinCents != null && item.priceMaxCents != null) {
    return `${formatCents(item.priceMinCents)}–${formatCents(item.priceMaxCents)}`
  }
  return ""
}

export function installLabel(cents: number | null) {
  return cents == null ? null : `Install ${formatCents(cents)}`
}

function clip(value: string, max: number) {
  return value.trim().slice(0, max)
}

export function parseItemDraft(input: {
  category?: string
  brand?: string
  model?: string
  finish?: string
  size?: string
  price?: string | null
  priceMin?: string | null
  priceMax?: string | null
  installPrice?: string | null
  inStock?: boolean | string
}): { ok: true; item: ItemDraft } | { ok: false; message: string } {
  const category = (input.category ?? "").trim()
  if (!isCategoryId(category)) return { ok: false, message: "Pick a category from the list." }
  const brand = clip(input.brand ?? "", 60)
  const model = clip(input.model ?? "", 80)
  if (brand.length < 2) return { ok: false, message: "Add the brand." }
  if (model.length < 2) return { ok: false, message: "Add the model or service name." }
  const price = dollarsToCents(input.price ?? "")
  if (!price.ok) return price
  const low = dollarsToCents(input.priceMin ?? "")
  if (!low.ok) return low
  const high = dollarsToCents(input.priceMax ?? "")
  if (!high.ok) return high
  const install = dollarsToCents(input.installPrice ?? "")
  if (!install.ok) return install
  if ((low.cents == null) !== (high.cents == null)) {
    return { ok: false, message: "Enter both the low and the high price, or leave the range blank." }
  }
  if (low.cents != null && high.cents != null && high.cents < low.cents) {
    return { ok: false, message: "The high price has to be at least the low price." }
  }
  return {
    ok: true,
    item: {
      category,
      brand,
      model,
      finish: clip(input.finish ?? "", 40),
      size: clip(input.size ?? "", 40),
      priceCents: price.cents,
      priceMinCents: price.cents == null ? low.cents : null,
      priceMaxCents: price.cents == null ? high.cents : null,
      installCents: install.cents,
      inStock: parseInStock(input.inStock, true),
    },
  }
}

function parseCsvLine(line: string) {
  const cells: string[] = []
  let current = ""
  let quoted = false
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i]
    if (quoted) {
      if (char === '"') {
        if (line[i + 1] === '"') {
          current += '"'
          i += 1
        } else quoted = false
      } else current += char
      continue
    }
    if (char === '"') {
      quoted = true
      continue
    }
    if (char === ",") {
      cells.push(current)
      current = ""
      continue
    }
    current += char
  }
  cells.push(current)
  return cells.map((cell) => cell.trim())
}

export function parseInventoryCsv(text: string): { items: ItemDraft[]; errors: { row: number; message: string }[] } {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim() && !line.trim().startsWith("#"))
  if (!lines.length) return { items: [], errors: [{ row: 1, message: "Add a header row and at least one part." }] }
  const header = parseCsvLine(lines[0] ?? "").map((cell) => cell.toLowerCase())
  const index = (name: string) => header.indexOf(name)
  if (index("category") < 0 || index("brand") < 0 || index("model") < 0) {
    return { items: [], errors: [{ row: 1, message: "The header needs category, brand, and model columns." }] }
  }
  const items: ItemDraft[] = []
  const errors: { row: number; message: string }[] = []
  for (let i = 1; i < lines.length && items.length + errors.length < 200; i += 1) {
    const cells = parseCsvLine(lines[i] ?? "")
    const cell = (name: string) => {
      const at = index(name)
      return at >= 0 ? cells[at] ?? "" : ""
    }
    const parsed = parseItemDraft({
      category: cell("category"),
      brand: cell("brand"),
      model: cell("model"),
      finish: cell("finish"),
      size: cell("size"),
      price: cell("price"),
      priceMin: cell("price_min"),
      priceMax: cell("price_max"),
      installPrice: cell("install_price"),
      inStock: cell("in_stock"),
    })
    if (!parsed.ok) errors.push({ row: i + 1, message: parsed.message })
    else items.push(parsed.item)
  }
  if (lines.length > 201) errors.push({ row: 202, message: "Only the first 200 parts are imported." })
  return { items, errors }
}

function norm(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
}

export function matchCatalogProduct(item: { category: string; brand: string; model: string }) {
  const brand = norm(item.brand)
  const model = norm(item.model)
  if (!brand || model.length < 3) return null
  const candidates = catalog.products.filter((product) => product.category === item.category && norm(product.brand) === brand)
  const exact = candidates.find((product) => norm(product.model) === model)
  if (exact) return exact
  return candidates
    .filter((product) => {
      const catalogModel = norm(product.model)
      return catalogModel.includes(model) || (model.includes(catalogModel) && catalogModel.length >= 4)
    })
    .sort((a, b) => norm(b.model).length - norm(a.model).length)[0] ?? null
}

export function toInventoryDto(row: {
  id: string
  category: string
  brand: string
  model: string
  finish: string
  size: string
  priceCents: number | null
  priceMinCents: number | null
  priceMaxCents: number | null
  installCents: number | null
  inStock: boolean
  photoPath: string | null
}): InventoryItemDto | null {
  if (!isCategoryId(row.category)) return null
  return {
    id: row.id,
    category: row.category,
    categoryLabel: categoryLabel(row.category),
    brand: row.brand,
    model: row.model,
    finish: row.finish,
    size: row.size,
    priceCents: row.priceCents,
    priceMinCents: row.priceMinCents,
    priceMaxCents: row.priceMaxCents,
    installCents: row.installCents,
    priceLabel: priceLabel(row),
    installLabel: installLabel(row.installCents),
    inStock: row.inStock,
    photoUrl: row.photoPath ? `/api/shops/inventory/${row.id}/photo` : null,
  }
}

const SHOP_VISUAL: Record<string, string> = {
  wheels: "ten thin spokes, a shop stock wheel",
  tires: "an all-season tire from the shop",
  wrap: "a vinyl wrap color the shop stocks",
  tint: "window film the shop installs",
  paint: "a paint color the shop sprays",
}

export function toShopProduct(item: InventoryItemDto, shopName: string): Product {
  const note = [item.priceLabel, item.installLabel].filter(Boolean).join(" · ")
  return {
    id: `shopitem-${item.id}`,
    category: item.category,
    region: item.category === "interior" || item.category === "upholstery" ? "seats" : item.category,
    brand: item.brand,
    model: item.model,
    phase: 1,
    about: `From ${shopName}`,
    finishes: item.finish ? [item.finish] : undefined,
    sizes: item.size ? [item.size] : undefined,
    priceNote: note || `From ${shopName}`,
    searchQuery: `${item.brand} ${item.model}`,
    retailers: [],
    visual: SHOP_VISUAL[item.category] || `a ${item.category} part from the shop`,
    imageUrl: item.photoUrl || undefined,
    shopItemId: item.id,
    shopName,
    shopOwned: true,
    shopInStock: item.inStock,
  }
}

export function buildShopMenu(shopName: string, items: InventoryItemDto[]): ShopMenu {
  const byProductId: Record<string, { inStock: boolean }> = {}
  const extras: Product[] = []
  for (const item of items) {
    const match = matchCatalogProduct(item)
    if (match) {
      const current = byProductId[match.id]
      byProductId[match.id] = { inStock: Boolean(current?.inStock || item.inStock) }
    } else extras.push(toShopProduct(item, shopName))
  }
  return { shopName, byProductId, extras }
}

export function quoteLines(input: {
  rendered: { productId: string; label: string; option?: string }[]
  build: { productId: string; label: string; option?: string; shopItemId?: string; shopName?: string }[]
}): QuoteLine[] {
  const catalogLines = input.rendered.length
    ? input.rendered.map((row) => ({ productId: row.productId, label: row.label, option: row.option }))
    : input.build
        .filter((row) => !row.shopItemId)
        .map((row) => ({ productId: row.productId, label: row.label, option: row.option }))
  const shopLines = input.build
    .filter((row) => row.shopItemId)
    .map((row) => ({
      shopItemId: row.shopItemId,
      fromShop: row.shopName,
      label: row.label,
      option: row.option,
    }))
  return [...catalogLines, ...shopLines].slice(0, 8)
}

export function itemKey(item: { category: string; brand: string; model: string; finish: string; size: string }) {
  return [item.category, item.brand, item.model, item.finish, item.size].map((part) => part.trim().toLowerCase()).join("|")
}

export function slugifyShopName(name: string) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40)
  return base || "shop"
}
