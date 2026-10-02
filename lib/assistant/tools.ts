import { audienceOf, catalog, getProduct, interiorSection, productMatchesVehicle, productTitle, type CategoryId, type Product, type VehicleQuery } from "@/lib/catalog"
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
  trim?: string | null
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
      plusDiameters: spec.plusDiameters,
      offsetMin: spec.offsetMin,
      offsetMax: spec.offsetMax,
      tireSizes: spec.tireSizes,
      plusTireSizes: spec.plusTireSizes,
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
      category: shop.category ?? null,
      distanceMiles: shop.distanceMiles ?? null,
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

const BUILD_SECTIONS = [
  { id: "steering", label: "steering wheel" },
  { id: "shifter", label: "shift knob" },
  { id: "seats", label: "seats" },
  { id: "ambient", label: "lighting" },
] as const

export type InteriorBuildLine = Suggestion & { lowUsd: number; section: string; sectionLabel: string }

export type InteriorBuild = {
  lines: InteriorBuildLine[]
  totalLowUsd: number
  omitted: string[]
  note: string
}

export function isInteriorBuildRequest(query: string) {
  const text = query.toLowerCase()
  const interior = /interior|cabin|seat|steering|shift knob|ambient/.test(text)
  const budget = /\$\s?[0-9]/.test(text) || /\bunder\s+\$?\s?[0-9]/.test(text)
  return interior && budget
}

/** First dollar amount in a published note. Ranges are written "$150–300", so this is the floor. */
export function listedFloorUsd(note?: string | null) {
  const match = note?.match(/\$([0-9][0-9,]*)/)
  if (!match) return null
  const value = Number(match[1].replace(/,/g, ""))
  return Number.isFinite(value) ? value : null
}

function buildPreference(product: Product, query: string) {
  const hay = `${product.brand} ${product.model} ${product.about} ${product.visual} ${(product.finishes ?? []).join(" ")}`.toLowerCase()
  let score = 0
  if (/\bred\b/.test(query) && /\bred\b/.test(hay)) score += 5
  if (/sport/.test(query)) {
    if (/flat|weighted|metal|stitch/.test(hay)) score += 3
    if (/wood/.test(hay)) score -= 3
  }
  return score
}

/**
 * One listed part from each cabin section, using published price floors only.
 * The total is the sum of those floors, not a shop quote.
 */
export function planInteriorBuild(input: { query: string; budgetUsd: number; vehicle?: VehicleQuery | null }): InteriorBuild {
  const query = input.query.toLowerCase()
  const budget = input.budgetUsd
  const groups = BUILD_SECTIONS.map((section) =>
    catalog.products
      .filter((product) => product.category === "interior" && interiorSection(product) === section.id)
      .filter((product) => productMatchesVehicle(product, input.vehicle))
      .filter((product) => listedFloorUsd(product.priceNote) != null)
      .sort((a, b) => {
        const score = buildPreference(b, query) - buildPreference(a, query)
        if (score !== 0) return score
        return (listedFloorUsd(a.priceNote) ?? 0) - (listedFloorUsd(b.priceNote) ?? 0)
      }),
  )
  const best: { current: { items: Product[]; score: number; sum: number } | null } = { current: null }
  const chosen: Product[] = []
  function walk(index: number, score: number, sum: number) {
    if (index === groups.length) {
      const current = best.current
      if (!chosen.length) return
      if (
        !current ||
        chosen.length > current.items.length ||
        (chosen.length === current.items.length && (score > current.score || (score === current.score && sum < current.sum)))
      ) {
        best.current = { items: [...chosen], score, sum }
      }
      return
    }
    walk(index + 1, score, sum)
    for (const product of groups[index]) {
      const low = listedFloorUsd(product.priceNote) ?? 0
      if (sum + low > budget) continue
      chosen.push(product)
      walk(index + 1, score + buildPreference(product, query), sum + low)
      chosen.pop()
    }
  }
  walk(0, 0, 0)
  const picked = new Map((best.current?.items ?? []).map((product) => [interiorSection(product), product]))
  const lines: InteriorBuildLine[] = []
  for (const section of BUILD_SECTIONS) {
    const product = picked.get(section.id)
    if (!product) continue
    const low = listedFloorUsd(product.priceNote) ?? 0
    lines.push({
      productId: product.id,
      label: productTitle(product),
      priceNote: product.priceNote ?? null,
      category: product.category,
      reason: product.about,
      lowUsd: low,
      section: section.id,
      sectionLabel: section.label,
    })
  }
  const totalLowUsd = lines.reduce((sum, line) => sum + line.lowUsd, 0)
  const omitted = BUILD_SECTIONS.filter((section) => !picked.has(section.id)).map((section) => section.label)
  const redLight = /\bred\b/.test(query) && !lines.some((line) => line.section === "ambient" && /\bred/i.test(`${line.label} ${line.reason} ${line.priceNote}`))
  const parts = lines.map((line) => `${line.sectionLabel}: ${line.label} (${line.priceNote || "price not listed"}, floor $${line.lowUsd})`)
  const sentences = [
    lines.length
      ? `Build: ${parts.join("; ")}.`
      : "Nothing in the catalog fit that interior budget.",
    lines.length ? `Listed floors add up to $${totalLowUsd}. Each figure is the low end of a published range, not a shop quote.` : "",
    omitted.length ? `Left out because the remaining budget could not cover a listed ${omitted.join(", ")}.` : "",
    redLight && lines.some((line) => line.section === "ambient")
      ? "The catalog has no red interior light. The lighting line is a listed kit in another color."
      : "",
  ].filter(Boolean)
  return { lines, totalLowUsd, omitted, note: sentences.join(" ") }
}

function styleTerms(query: string) {
  if (query.includes("jdm")) return ["rays", "volk", "enkei", "work", "advan", "nardi"]
  if (query.includes("murder")) return ["black", "satin", "matte"]
  if (query.includes("aggressive")) return ["advan", "vossen", "lower", "lip"]
  return []
}
