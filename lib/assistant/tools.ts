import { audienceOf, catalog, getProduct, productMatchesVehicle, productTitle, type CategoryId, type VehicleQuery } from "@/lib/catalog"
import { fitmentBadge } from "@/lib/fitment/badge"
import { lookupFitment } from "@/lib/fitment"
import { findShops } from "@/lib/shops"

export type Suggestion = {
  productId: string
  label: string
  priceNote: string | null
  category: string
  reason: string
}

const CATEGORIES = new Set<string>(catalog.categories.map((item) => item.id))
const STOP = new Set(["the", "and", "for", "under", "with", "want", "look", "like", "this", "that"])

export async function searchCatalog(input: {
  query?: string
  category?: string
  budgetUsd?: number | null
  vehicle?: VehicleQuery | null
}): Promise<Suggestion[]> {
  const query = (input.query || "").toLowerCase()
  const tokens = query.split(/[^a-z0-9+]+/).filter((token) => token.length > 2 && !STOP.has(token))
  const category = input.category && CATEGORIES.has(input.category) ? (input.category as CategoryId) : null
  const style = styleTerms(query)
  return catalog.products
    .filter((product) => (category ? product.category === category : true))
    .filter((product) => productMatchesVehicle(product, input.vehicle))
    .filter((product) => {
      if (!tokens.length && !style.length) return true
      const hay = `${product.brand} ${product.model} ${product.about} ${product.visual}`.toLowerCase()
      if (tokens.some((token) => hay.includes(token))) return true
      return style.some((term) => hay.includes(term))
    })
    .filter((product) => withinBudget(product.priceNote, product.category, input.budgetUsd))
    .slice(0, 8)
    .map((product) => ({
      productId: product.id,
      label: productTitle(product),
      priceNote: product.priceNote ?? null,
      category: product.category,
      reason: product.about,
    }))
}

export async function explainFitment(input: {
  year?: number | null
  make?: string | null
  model?: string | null
  productId?: string
  size?: string | null
}) {
  const product = input.productId ? getProduct(input.productId) : null
  if (product && audienceOf(product.category) === "motorcycle") {
    return {
      product: productTitle(product),
      source: "none" as const,
      note: "Bolt-pattern badges are for cars. This motorcycle part stays hidden unless the confirmed bike matches the listing. The shop still confirms fitment.",
      boltPattern: null,
      centerBore: null,
      diameters: [] as number[],
      badge: null,
    }
  }
  const spec = await lookupFitment(input)
  const badge = product ? fitmentBadge({ productId: product.id, size: input.size, spec }) : null
  return {
    product: product ? productTitle(product) : null,
    source: spec.source,
    note: spec.note,
    boltPattern: spec.boltPattern,
    centerBore: spec.centerBore,
    diameters: spec.diameters,
    badge,
  }
}

export async function suggestShops(input: { zip?: string | null; kind?: string | null }) {
  const result = await findShops(input)
  return {
    source: result.source,
    note: result.note,
    shops: result.shops.map((shop) => ({
      name: shop.name,
      city: shop.city,
      address: shop.address,
      partner: shop.partner,
      source: shop.source,
    })),
  }
}

function withinBudget(note: string | undefined, category: string, budget?: number | null) {
  if (!budget || budget <= 0 || !note) return true
  const match = note.match(/\$([0-9,]+)/)
  if (!match) return true
  const low = Number(match[1].replace(/,/g, ""))
  const cost = category === "wheels" && /each/i.test(note) ? low * 4 : low
  return cost <= budget
}

function styleTerms(query: string) {
  if (query.includes("jdm")) return ["rays", "volk", "enkei", "work", "advan", "nardi"]
  if (query.includes("murder")) return ["black", "satin", "matte"]
  if (query.includes("aggressive")) return ["advan", "vossen", "lower", "lip"]
  return []
}
