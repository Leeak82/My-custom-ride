import type { Product } from "@/lib/catalog"
import { illustrationSpec } from "@/lib/part-art"

const PREVIEW_PREFIX = /^early preview\.\s*/i

export function stripPreviewPrefix(text: string) {
  return text.replace(PREVIEW_PREFIX, "").trim()
}

export function wordCount(text: string) {
  return text.trim().split(/\s+/).filter(Boolean).length
}

function unique(values: string[]) {
  const seen = new Set<string>()
  const out: string[] = []
  for (const value of values) {
    const chip = value.trim()
    const key = chip.toLowerCase()
    if (!chip || seen.has(key)) continue
    seen.add(key)
    out.push(chip)
  }
  return out
}

function finishChips(product: Product) {
  const finish = product.finishes?.[0] || product.finishName || ""
  if (!finish) return []
  if (/black with red stitch/i.test(finish)) return ["Black", "Red stitch"]
  if (/wood/i.test(finish)) return ["Wood rim"]
  if (wordCount(finish) <= 3) return [finish]
  return []
}

function styleChips(product: Product) {
  const spec = illustrationSpec(product)
  if (spec.kind === "steering") {
    if (spec.style === "flat") return ["Flat-bottom"]
    if (spec.style === "wood") return ["Wood rim", "3-spoke"]
    return ["3-spoke"]
  }
  if (spec.kind === "tint") return [`${spec.vlt}% tint`]
  if (spec.kind === "stance") {
    const inches = spec.inches
    const amount = Number.isInteger(Math.abs(inches)) ? String(Math.abs(inches)) : String(Math.abs(inches))
    if (inches < 0) return [`${amount} in drop`]
    if (inches > 0) return [`${amount} in lift`]
    return ["Stock height"]
  }
  if (spec.kind === "seat" && spec.stitch) {
    const red = /red stitch/i.test(`${product.visual} ${(product.finishes ?? []).join(" ")}`)
    return [red ? "Red stitch" : "Stitch"]
  }
  if (spec.kind === "chip") {
    if (spec.finish === "matte") return ["Matte"]
    if (spec.finish === "satin") return ["Satin"]
    if (spec.finish === "carbon") return ["Carbon"]
    if (product.category === "wrap" || product.category === "paint") return ["Gloss"]
  }
  if (spec.kind === "light") {
    if (spec.style === "bar") return ["Light bar"]
    if (spec.style === "signal") return ["Signal"]
    return ["Headlamp"]
  }
  if (spec.kind === "body") return [spec.style === "flare" ? "Flares" : "Front lip"]
  return []
}

/** A color or material, when the card would otherwise repeat a cut-off sentence. */
function detailChips(product: Product) {
  const known: Record<string, string> = {
    "uph-alcantara-avant": "Camel",
    "uph-suedezkin": "Microfiber suede",
    "uph-perf-suedezkin": "Perforated",
    "uph-spradling-vinyl": "Vinyl",
    "uph-katzkin-door-vinyl": "Vinyl",
    "uph-silver-lining-headliner": "Foam-backed",
    "uph-alcantara-headliner": "Foam-backed",
    "uph-suede-headliner": "Stretch suede",
    "uph-starlight-sedan": "Fiber optic",
    "uph-weathertech-civic-2022": "Floor liner",
    "uph-dash-2080-m12": "Matte black",
    "uph-katzkin-thread": "Thread",
  }
  const chip = known[product.id]
  return chip ? [chip] : []
}

/** Short labels for a part card. Each chip is at most three words. */
export function partChips(product: Product) {
  return unique([...styleChips(product), ...finishChips(product), ...detailChips(product)])
    .filter((chip) => wordCount(chip) <= 3)
    .slice(0, 3)
}

/** First sentence, without treating a price decimal as a period. */
function firstSentence(text: string) {
  const match = text.match(/^[\s\S]*?[.!?]+(?=\s|$)/)
  return (match ? match[0] : text).trim()
}

function priceUnit(sentence: string) {
  const text = sentence.toLowerCase()
  if (/per linear yard|\ba yard\b|per yard|by the yard|linear yard/.test(text)) return "/yd"
  if (/linear foot|\ba foot\b|per foot|by the foot/.test(text)) return "/ft"
  if (/\ba spool\b|per spool/.test(text)) return "/spool"
  return ""
}

function withPriceUnit(amount: string, unit: string) {
  const compact = amount.replace(/\s+/g, "")
  if (!unit || /[–-]/.test(compact)) return compact
  const match = compact.match(/^\$(\d{1,3}(?:,\d{3})*|\d+)(?:\.\d{2})?$/)
  if (!match) return `${compact}${unit}`
  return `$${match[1]}${unit}`
}

/** A dollar amount from the first sentence, with /yd, /ft, or /spool when that sentence sells a unit. */
export function shortPrice(product: Pick<Product, "feedPrice" | "priceNote">) {
  const feed = product.feedPrice?.trim()
  if (feed && wordCount(feed) <= 6) return feed
  const note = product.priceNote?.trim() ?? ""
  const first = firstSentence(note)
  const match = first.match(/\$[\d,]+(?:\.\d{2})?(?:\s*[–-]\s*\$?[\d,]+(?:\.\d{2})?)?/)
  if (!match) return null
  return withPriceUnit(match[0], priceUnit(first))
}

/** A complete line of at most six words. Longer sentences stay behind the info control. */
export function partCaption(product: Product) {
  if (partChips(product).length) return null
  const about = stripPreviewPrefix(product.about)
  const sentence = firstSentence(about)
  if (!sentence || wordCount(sentence) > 6) return null
  return sentence
}

/** Longer copy for the info control. Empty when the card already says it. */
export function partInfo(product: Product) {
  const about = stripPreviewPrefix(product.about)
  const price = product.priceNote?.trim() ?? ""
  const bits: string[] = []
  if (about && (wordCount(about) > 6 || /[.!?].+\S/.test(about))) bits.push(about)
  if (price && wordCount(price) > 6) bits.push(price)
  if (product.imageCredit) bits.push(product.imageCredit)
  if (product.feedFitment && wordCount(product.feedFitment) > 3) bits.push(product.feedFitment)
  return bits.join(" ")
}

export function fitStatusChip(status: "fits" | "partial" | "mods" | "wont") {
  if (status === "wont") return "Won't fit"
  if (status === "partial") return "Not verified"
  if (status === "mods") return "Spacers"
  return "Fits"
}
