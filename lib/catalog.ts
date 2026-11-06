import catalogJson from "@/data/catalog.json"
import { fallbackById } from "@/lib/mod-fallbacks"
import { normalizeLogoPlacement, normalizeLogoTransform, type LogoTransform } from "@/lib/logo-placement"

export type CategoryId =
  | "wheels"
  | "tires"
  | "wrap"
  | "tint"
  | "stance"
  | "bodykit"
  | "lights"
  | "interior"
  | "exhaust"
  | "mwheels"
  | "graphics"
  | "mlights"
  | "mseats"
  | "bars"
  | "levers"
  | "screen"
  | "tank"
  | "paint"
  | "decal"
  | "fleet"
  | "upholstery"
  | "audio"
  | "calipers"
  | "underglow"
export type InteriorSection = "seats" | "steering" | "ambient" | "shifter" | "trim" | "headliner" | "floor" | "cargo"
export type Retailer =
  | "carid"
  | "tirerack"
  | "amazon"
  | "ebay"
  | "crutchfield"
  | "sonic"
  | "realtruck"
  | "revzilla"
  | "autoanything"
  | "discounttire"
  | "direct"
export type PhotoKind = "exterior" | "interior"
export type VehicleClass = "car" | "motorcycle"
export type CatalogAudience = VehicleClass | "any"

export type Product = {
  id: string
  category: CategoryId
  region: string
  brand: string
  model: string
  phase: 1 | 2
  about: string
  construction?: string
  line?: string
  code?: string
  finishName?: string
  hex?: string
  vlt?: number
  inches?: number
  films?: string[]
  finishes?: string[]
  sizes?: string[]
  /** Published wheel center bore, in millimeters, when the catalog lists one. */
  centerBore?: number | null
  /** Published wheel offset, in millimeters, when the catalog lists one. */
  offset?: number | null
  priceNote?: string
  searchQuery: string
  retailers: Retailer[]
  visual: string
  /** Direct product page. Used instead of an affiliate id. */
  sourceUrl?: string
  /** Interior catalog group. Exterior products leave this empty. */
  section?: InteriorSection
  /** When set, the part is only listed for these vehicles. */
  vehicles?: { make: string; model?: string; yearMin?: number; yearMax?: number }[]
  /**
   * Universal, a list of body styles, or a specific year/make/model.
   * A `vehicles` list means year/make/model when this field is omitted.
   */
  fitment?: { kind: "universal" } | { kind: "bodies"; bodies: string[] } | { kind: "ymm" }
  /** Cabin upholstery that takes a screen stitch color. */
  stitch?: boolean
  /**
   * Licensed product photo from an affiliate feed or SEMA Data.
   * When this is an http(s) URL, the catalog shows it instead of the illustration.
   */
  imageUrl?: string
  /** Retailer credit for a licensed photo, such as "Image: Tire Rack". */
  imageCredit?: string
  /** Exact price from a licensed feed. The catalog price note stays the fallback. */
  feedPrice?: string
  /** Retailer that supplied the feed row. */
  feedRetailer?: string
  /** Affiliate or product link from the feed. */
  affiliateUrl?: string
  /** Fitment text from the feed, when the row included it. */
  feedFitment?: string
  /** Set when this row is a shop's own inventory item, not a catalog SKU. */
  shopItemId?: string
  shopName?: string
  shopOwned?: boolean
  shopInStock?: boolean
}

export type Category = {
  id: CategoryId
  label: string
  kind: PhotoKind
  blurb: string
  /** Defaults to car, so motorcycle tabs stay out of the car browser. "any" shows for both. */
  audience?: CatalogAudience
}

export type Catalog = {
  categories: Category[]
  products: Product[]
}

export type RenderOptions = {
  finish?: string
  size?: string
  film?: string
  hex?: string
  text?: string
  placement?: string
  company?: string
  phone?: string
  website?: string
  logoId?: string
  logoScale?: number
  logoPlacement?: LogoTransform
  intensity?: "low" | "medium" | "high"
  night?: boolean
  visor?: boolean
}

export const catalog = catalogJson as Catalog

const TINT_LEVELS = [5, 20, 35, 50, 70]

export function validateCatalog(data: Catalog = catalog) {
  const errors: string[] = []
  const ids = new Set<string>()
  for (const product of data.products) {
    if (ids.has(product.id)) errors.push(`duplicate id ${product.id}`)
    ids.add(product.id)
    if (!product.brand || !product.model || !product.searchQuery || !product.visual) {
      errors.push(`${product.id} is missing brand, model, search, or visual`)
    }
    if (!data.categories.some((category) => category.id === product.category)) {
      errors.push(`${product.id} has unknown category`)
    }
    if (product.category === "wheels") {
      if (!product.finishes?.length || !product.sizes?.length) {
        errors.push(`${product.id} needs finishes and sizes`)
      }
    }
    if (product.category === "wrap" && !product.code) {
      errors.push(`${product.id} needs a film code`)
    }
    if (product.category === "stance" && typeof product.inches !== "number") {
      errors.push(`${product.id} needs a height in inches`)
    }
    if ((product.category === "interior" || product.category === "upholstery") && product.phase !== 2) {
      errors.push(`${product.id} should stay marked phase 2`)
    }
    if ((product.category === "upholstery" || product.category === "audio") && (!product.priceNote || !product.sourceUrl)) {
      errors.push(`${product.id} needs a published price note and a source page`)
    }
    if (product.category === "paint" && (!product.hex || !product.finishes?.length)) {
      errors.push(`${product.id} needs a swatch and finishes`)
    }
    if ((product.category === "calipers" || product.category === "underglow") && (!product.priceNote || !product.sourceUrl || !product.hex)) {
      errors.push(`${product.id} needs a published price note, a source page, and a swatch`)
    }
    if (product.category === "decal" && !product.hex) errors.push(`${product.id} needs a swatch`)
    if (product.imageUrl != null && product.imageUrl !== "" && !/^https?:\/\//i.test(product.imageUrl)) {
      errors.push(`${product.id} imageUrl must be an http(s) URL`)
    }
    const audience = data.categories.find((category) => category.id === product.category)?.audience ?? "car"
    if (audience === "motorcycle") {
      if (!product.priceNote) errors.push(`${product.id} needs a published price note`)
      if (!product.sourceUrl) errors.push(`${product.id} needs a source page`)
    }
  }
  const vlts = data.products
    .filter((product) => product.category === "tint")
    .map((product) => product.vlt)
    .sort((a, b) => (a ?? 0) - (b ?? 0))
  if (JSON.stringify(vlts) !== JSON.stringify(TINT_LEVELS)) {
    errors.push(`tint catalog must be ${TINT_LEVELS.join("/")}%`)
  }
  return errors
}

export function getProduct(id: string) {
  return catalog.products.find((product) => product.id === id) ?? fallbackById(id)
}

export function productsIn(category: CategoryId) {
  return catalog.products.filter((product) => product.category === category)
}

export function showWheelFitCopy(category: string) {
  return category === "wheels"
}

export function brandsForSection(products: Product[], section: InteriorSection | "all") {
  const rows = section === "all" ? products : products.filter((product) => interiorSection(product) === section)
  return [...new Set(rows.map((product) => product.brand))]
}

export function interiorSection(product: Product): InteriorSection | null {
  if (product.section) return product.section
  if (product.region === "seats" || product.region === "steering" || product.region === "ambient") {
    return product.region
  }
  if (product.region === "shifter" || product.region === "trim") return product.region
  if (product.region === "headliner") return "headliner"
  if (product.region === "floor" || product.region === "carpet") return "floor"
  if (product.region === "cargo" || product.region === "trunk" || product.category === "audio") return "cargo"
  return product.category === "interior" ? "seats" : null
}

export type VehicleQuery = {
  year?: number | null
  make?: string | null
  model?: string | null
  trim?: string | null
  /** sedan, coupe, hatch, wagon, suv, van, truck, convertible, motorcycle, or unknown. */
  body?: string | null
  /** False when the rider typed the vehicle instead of choosing it from NHTSA. */
  listed?: boolean
  class?: VehicleClass
}

export function audienceOf(category: CategoryId): CatalogAudience {
  return catalog.categories.find((item) => item.id === category)?.audience ?? "car"
}

export function productMatchesVehicle(product: Product, vehicle: VehicleQuery | null | undefined) {
  const audience = audienceOf(product.category)
  if (audience !== "any") {
    if (vehicle?.class && audience !== vehicle.class) return false
    if (!vehicle?.class && audience === "motorcycle") return false
  }
  if (!product.vehicles?.length) return true
  if (vehicle?.listed === false) return false
  if (!vehicle?.make) return false
  const make = vehicle.make.trim().toLowerCase()
  return product.vehicles.some((row) => {
    const rowMake = row.make.toLowerCase()
    if (!make.includes(rowMake) && !rowMake.includes(make)) return false
    if (row.model && !modelMatches(vehicle.model || "", row.model)) return false
    if ((row.yearMin || row.yearMax) && !vehicle.year) return false
    if (vehicle.year && row.yearMin && vehicle.year < row.yearMin) return false
    if (vehicle.year && row.yearMax && vehicle.year > row.yearMax) return false
    return true
  })
}

function modelMatches(vehicleModel: string, productModel: string) {
  const have = vehicleModel.toLowerCase()
  const want = productModel.toLowerCase()
  let from = 0
  while (from <= have.length) {
    const idx = have.indexOf(want, from)
    if (idx < 0) break
    const before = idx > 0 ? have[idx - 1] : ""
    const after = have[idx + want.length] ?? ""
    if (!/[a-z0-9]/.test(before) && !/[a-z0-9]/.test(after)) return true
    from = idx + 1
  }
  return compactName(have) === compactName(want)
}

function compactName(value?: string | null) {
  return (value || "").toLowerCase().replace(/[^a-z0-9]/g, "")
}

export function kindOf(category: CategoryId): PhotoKind {
  return catalog.categories.find((item) => item.id === category)?.kind ?? "exterior"
}

export function photoKindFor(product: Product): PhotoKind {
  return kindOf(product.category)
}

export function normalizeOptions(product: Product, input: RenderOptions = {}): RenderOptions {
  const base = normalizeOptionFields(product, input)
  if (!product.id.startsWith("custom-")) return base
  const text = clip(input.text, 180)
  return text ? { ...base, text } : base
}

function normalizeOptionFields(product: Product, input: RenderOptions = {}): RenderOptions {
  if (product.category === "paint") {
    const finish =
      input.finish && product.finishes?.includes(input.finish) ? input.finish : product.finishes?.[0] || "gloss"
    const hex = product.id === "paint-custom" ? cleanHex(input.hex) || product.hex || "#6B6E70" : product.hex
    return { finish, hex }
  }
  if (product.category === "decal") {
    return {
      hex: cleanHex(input.hex) || product.hex || "#C8102E",
      text: clip(input.text, 32),
    }
  }
  if (product.category === "fleet") {
    const placement = normalizeLogoPlacement(input.placement || product.region)
    return {
      placement,
      company: clip(input.company, 48),
      phone: clip(input.phone, 24),
      website: clip(input.website, 48),
      logoId: input.logoId?.slice(0, 40) || undefined,
      logoScale: clampLogoScale(input.logoScale),
      logoPlacement: normalizeLogoTransform(input.logoPlacement, placement),
    }
  }
  if (product.category === "wheels") {
    const finish =
      input.finish && product.finishes?.includes(input.finish)
        ? input.finish
        : product.finishes?.[0]
    const size =
      input.size && product.sizes?.includes(input.size) ? input.size : product.sizes?.[0]
    return { finish, size }
  }
  if (product.category === "tint") {
    const film =
      input.film && product.films?.includes(input.film) ? input.film : product.films?.[0]
    return { ...(film ? { film } : {}), ...(input.visor ? { visor: true } : {}) }
  }
  if (product.category === "calipers") {
    const custom = product.id === "caliper-custom"
    const finish =
      input.finish && product.finishes?.includes(input.finish) ? input.finish : product.finishes?.[0]
    const hex = custom ? cleanHex(input.hex) || product.hex || "#E10600" : caliperFinishHex(finish, product.hex)
    const text = product.id === "mgp-caliper-covers" ? "" : clip(input.text, 16)
    return { finish, hex, ...(text ? { text } : {}) }
  }
  if (product.category === "underglow") {
    const intensity = input.intensity === "low" || input.intensity === "high" ? input.intensity : "medium"
    return {
      hex: cleanHex(input.hex) || product.hex || "#7C3AED",
      intensity,
      night: Boolean(input.night),
    }
  }
  if (product.category === "upholstery") {
    const finish =
      input.finish && product.finishes?.includes(input.finish) ? input.finish : product.finishes?.[0]
    return product.stitch
      ? { finish, hex: cleanHex(input.hex) || "#C8102E" }
      : finish
        ? { finish, hex: product.hex }
        : { hex: product.hex }
  }
  if (product.category === "audio") return {}
  if (product.finishes?.length) {
    const finish =
      input.finish && product.finishes.includes(input.finish)
        ? input.finish
        : product.finishes[0]
    return { finish }
  }
  return {}
}

export function clampLogoScale(value: number | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value)) return 1
  return Math.min(1.4, Math.max(0.6, value))
}

export function productTitle(product: Product) {
  if (product.code) {
    return [product.brand, product.line, product.code, product.model]
      .filter(Boolean)
      .join(" ")
  }
  return `${product.brand} ${product.model}`
}

export function optionLabel(product: Product, options: RenderOptions) {
  const parts: string[] = []
  if (options.finish) parts.push(options.finish)
  if (
    options.hex &&
    (product.category === "paint" ||
      product.category === "decal" ||
      product.category === "calipers" ||
      product.category === "underglow" ||
      product.stitch)
  ) {
    parts.push(options.hex)
  }
  if (options.intensity) parts.push(options.intensity)
  if (options.night) parts.push("night")
  if (options.text) parts.push(options.text)
  if (options.placement) parts.push(options.placement)
  if (options.company) parts.push(options.company)
  if (options.size) parts.push(options.size)
  if (options.film) parts.push(options.film)
  if (options.visor) parts.push("visor strip")
  if (typeof product.vlt === "number") parts.push(`${product.vlt}% VLT`)
  if (typeof product.inches === "number") {
    const sign = product.inches > 0 ? "+" : ""
    parts.push(`${sign}${product.inches} in`)
  }
  return parts.join(" · ")
}

const CALIPER_FINISH_HEX: Record<string, string> = {
  Red: "#E10600",
  Yellow: "#F5D000",
  Gold: "#C6A15B",
  Black: "#1A1A1A",
}

/** Screen swatches for named caliper finishes. Not a paint formula. */
export function caliperFinishHex(finish?: string, fallback = "#E10600") {
  if (!finish) return fallback || "#E10600"
  return CALIPER_FINISH_HEX[finish] || fallback || "#E10600"
}

function cleanHex(value: string | undefined) {
  if (!value) return undefined
  const match = value.trim().match(/^#?([0-9a-fA-F]{6})$/)
  return match ? `#${match[1].toUpperCase()}` : undefined
}

function clip(value: string | undefined, max: number) {
  return (value || "").replace(/[\r\n]/g, " ").trim().slice(0, max)
}
