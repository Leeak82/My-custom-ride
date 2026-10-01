import type { CategoryId } from "@/lib/catalog"
import type { FeedFitment } from "@/lib/feeds/types"

const RULES: [CategoryId, RegExp][] = [
  ["underglow", /underglow|under-?glow|rock light/i],
  ["calipers", /caliper/i],
  ["tint", /window tint|tint film|\btint\b/i],
  ["wrap", /vinyl wrap|car wrap|\bwrap\b/i],
  ["audio", /subwoofer|speaker|amplifier|car audio/i],
  ["exhaust", /exhaust|muffler/i],
  ["stance", /coilover|lowering|lift kit|leveling kit|suspension/i],
  ["bodykit", /body kit|fender flare|front lip|side skirt/i],
  ["lights", /headlight|headlamp|tail light|taillight|fog light/i],
  ["mlights", /turn signal|indicator lamp/i],
  ["mwheels", /motorcycle wheel|motorbike wheel|bike wheel/i],
  ["mseats", /motorcycle seat|motorbike seat/i],
  ["screen", /windscreen|windshield/i],
  ["bars", /handlebar/i],
  ["levers", /clutch lever|brake lever/i],
  ["tank", /tank pad/i],
  ["graphics", /graphics kit/i],
  ["upholstery", /upholstery|alcantara|katzkin|seat cover/i],
  ["interior", /steering wheel|shift knob|floor mat|headliner/i],
  ["tires", /\btires?\b|\btyres?\b/i],
  ["wheels", /\bwheels?\b|\brims?\b/i],
  ["decal", /decal|racing stripe|sticker/i],
  ["paint", /\bpaint\b|respray/i],
  ["fleet", /fleet logo|door logo/i],
]

export function httpUrl(value: unknown): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  if (!/^https?:\/\//i.test(trimmed)) return null
  return trimmed
}

export function asArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value
  if (value && typeof value === "object") return [value]
  return []
}

export function textOf(value: unknown): string {
  return typeof value === "string" ? value.trim() : ""
}

export function mapFeedCategory(...parts: unknown[]): CategoryId | null {
  const text = parts.map(textOf).filter(Boolean).join(" ")
  if (!text) return null
  for (const [category, pattern] of RULES) {
    if (pattern.test(text)) return category
  }
  return null
}

export function formatFeedPrice(amount: unknown, currency: unknown): string | null {
  if (typeof amount === "string" && !amount.replace(/[^0-9.]/g, "")) return null
  const value = typeof amount === "number" ? amount : typeof amount === "string" ? Number(amount.replace(/[^0-9.]/g, "")) : NaN
  if (!Number.isFinite(value) || value <= 0) return null
  const code = textOf(currency).toUpperCase() || "USD"
  if (code === "USD") return `$${value.toFixed(2)}`
  return `${value.toFixed(2)} ${code}`
}

export function imageCredit(retailer: string): string | null {
  const name = retailer.trim()
  if (!name) return null
  return `Image: ${name}`
}

/** Pull a year/make/model mention such as "2018-2024 Honda Civic" out of feed copy. */
export function parseFitmentText(text: string): FeedFitment | null {
  const match = text.match(
    /\b((?:19|20)\d{2})(?:\s*[-–]\s*((?:19|20)\d{2}))?\s+([A-Z][A-Za-z]+)\s+([A-Z0-9][A-Za-z0-9-]{1,24})\b/,
  )
  if (!match) return null
  const year = Number(match[1])
  const yearMax = match[2] ? Number(match[2]) : undefined
  return { year, yearMax, make: match[3], model: match[4] }
}

export function fitmentLabel(fitment: FeedFitment | null): string | null {
  if (!fitment?.make) return null
  const years =
    fitment.year && fitment.yearMax && fitment.yearMax !== fitment.year
      ? `${fitment.year}–${fitment.yearMax}`
      : fitment.year
        ? String(fitment.year)
        : ""
  return ["Fits", years, fitment.make, fitment.model].filter(Boolean).join(" ")
}

export function categoryQuery(category: CategoryId): string {
  const queries: Record<CategoryId, string> = {
    wheels: "car wheels",
    tires: "tires",
    wrap: "vinyl wrap",
    tint: "window tint",
    stance: "suspension lift",
    bodykit: "body kit",
    lights: "headlights",
    interior: "seat covers",
    exhaust: "exhaust",
    mwheels: "motorcycle wheels",
    graphics: "motorcycle graphics kit",
    mlights: "motorcycle turn signals",
    mseats: "motorcycle seat",
    bars: "motorcycle handlebar",
    levers: "motorcycle clutch lever",
    screen: "motorcycle windscreen",
    tank: "motorcycle tank pad",
    paint: "automotive paint",
    decal: "car decal",
    fleet: "fleet door logo",
    upholstery: "seat upholstery",
    audio: "car subwoofer",
    calipers: "brake calipers",
    underglow: "underglow",
  }
  return queries[category]
}
