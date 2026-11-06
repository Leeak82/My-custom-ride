export const ANALYTICS_EVENTS = [
  "sign_up",
  "vehicle_selected",
  "photo_classified",
  "upload",
  "photo_uploaded",
  "part_chosen",
  "render_started",
  "render_completed",
  "render_succeeded",
  "render_failed",
  "variant_picked",
  "before_after_shared",
  "before_after_downloaded",
  "buy_link_clicked",
  "fitment_checked",
  "shop_quote_requested",
  "quote_requested",
  "assistant_used",
  "referral_sent",
  "referral_redeemed",
  "paywall_viewed",
  "plan_purchased",
  "churn",
] as const

export type AnalyticsEventName = (typeof ANALYTICS_EVENTS)[number]

const NAMES = new Set<string>(ANALYTICS_EVENTS)

export function isAnalyticsEvent(name: string): name is AnalyticsEventName {
  return NAMES.has(name)
}

export function vehicleAnalyticsType(input: { className?: string | null; body?: string | null }) {
  if (input.className === "motorcycle" || input.body === "motorcycle") return "motorcycle"
  if (input.body === "truck") return "truck"
  return "car"
}

/** A short topic from a fixed list. The chat text itself is not stored. */
export function assistantTopic(text: string) {
  const value = text.toLowerCase()
  if (/\b(fit|bolt|offset|bore)\b/.test(value)) return "fitment"
  if (/\b(shop|quote|install)\b/.test(value)) return "shops"
  if (/\b(wheel|rim|tire)\b/.test(value)) return "wheels"
  if (/\b(wrap|vinyl|paint|color)\b/.test(value)) return "wrap"
  if (/\b(tint|window)\b/.test(value)) return "tint"
  if (/\b(stance|lower|lift|drop)\b/.test(value)) return "stance"
  if (/\b(seat|cabin|interior|upholster|dash|headliner)\b/.test(value)) return "interior"
  if (/\b(exhaust|muffler|slip-on)\b/.test(value)) return "exhaust"
  if (/\b(caliper|brake)\b/.test(value)) return "calipers"
  if (/\b(underglow|light|led)\b/.test(value)) return "lighting"
  return "general"
}

export function cleanCity(value: unknown) {
  if (typeof value !== "string") return ""
  const city = value.trim().replace(/\s+/g, " ")
  if (!city || city.length > 40) return ""
  if (/\d|@|https?:|\/|\\/.test(city)) return ""
  return city
}

export function sanitizeAnalyticsProps(name: string, props: Record<string, unknown>) {
  if (!isAnalyticsEvent(name)) return null
  const out: Record<string, string | number> = {}
  const take = (key: string, value: string | number) => {
    if (value === "" || Number.isNaN(value)) return
    out[key] = value
  }
  if (name === "sign_up") take("method", token(props.method, ["magic", "google"]))
  if (name === "vehicle_selected") {
    take("make", label(props.make, 40))
    take("model", label(props.model, 40))
    take("year", year(props.year))
    take("type", token(props.type, ["car", "truck", "motorcycle"]))
  }
  if (name === "photo_classified" || name === "upload" || name === "photo_uploaded") take("area", token(props.area, ["exterior", "interior"]))
  if (name === "part_chosen" || name === "render_started" || name === "render_completed" || name === "render_succeeded" || name === "render_failed" || name === "variant_picked" || name === "before_after_shared" || name === "before_after_downloaded") {
    take("category", label(props.category, 32))
    take("part", label(props.part, 64))
  }
  if (name === "render_failed") take("reason", label(props.reason, 40))
  if (name === "variant_picked") take("index", smallInt(props.index))
  if (name === "buy_link_clicked") {
    take("part", label(props.part, 64))
    take("retailer", label(props.retailer, 40))
  }
  if (name === "fitment_checked") take("result", token(props.result, ["found", "none", "fits", "mods", "check", "wont"]))
  if (name === "shop_quote_requested" || name === "quote_requested") {
    take("category", label(props.category, 32))
    take("city", cleanCity(props.city))
  }
  if (name === "assistant_used") take("topic", token(props.topic, ["fitment", "shops", "wheels", "wrap", "tint", "stance", "interior", "exhaust", "calipers", "lighting", "general"]))
  if (name === "referral_sent") take("channel", token(props.channel, ["share", "copy", "sms"]))
  if (name === "paywall_viewed") take("gate", token(props.gate, ["auth", "plan"]))
  if (name === "plan_purchased") {
    take("plan", token(props.plan, ["driver", "pro", "business"]))
    take("interval", token(props.interval, ["month", "year"]))
  }
  if (name === "churn") {
    take("plan", token(props.plan, ["driver", "pro", "business"]))
    take("stage", token(props.stage, ["canceled", "scheduled"]))
  }
  return out
}

function token(value: unknown, allowed: string[]) {
  const text = typeof value === "string" ? value.trim().toLowerCase() : ""
  return allowed.includes(text) ? text : ""
}

function label(value: unknown, max: number) {
  if (typeof value !== "string" && typeof value !== "number") return ""
  const text = String(value).trim().replace(/\s+/g, " ")
  if (!text || text.length > max) return ""
  if (/@|https?:|\n|\r|\/|\\/.test(text)) return ""
  return text
}

function year(value: unknown) {
  const number = typeof value === "number" ? value : Number(value)
  if (!Number.isInteger(number) || number < 1950 || number > 2100) return ""
  return number
}

function smallInt(value: unknown) {
  const number = typeof value === "number" ? value : Number(value)
  if (!Number.isInteger(number) || number < 1 || number > 4) return ""
  return number
}
