/**
 * Consumer prices and allowances live here. Annual is 10× monthly (2 months free).
 * Shop mode is a separate B2B plan and has no price in this file.
 */
/** Intro renders after sign-in. The one guest render is separate, so a new account gets four more. */
export const INTRO_RENDERS = 4

export const FINISHES = ["gloss", "metallic", "pearl", "matte", "chameleon", "candy"] as const
export type PaintFinish = (typeof FINISHES)[number]

export type ConsumerPlanId = "driver" | "pro" | "business"

export type Plan = {
  id: ConsumerPlanId
  name: string
  monthlyCents: number
  annualCents: number
  rendersPerMonth: number
  variants: 1 | 2
  hd: boolean
  priority: boolean
  logo: boolean
  commercial: boolean
  detail: string
}

export const PLANS: Record<ConsumerPlanId, Plan> = {
  driver: {
    id: "driver",
    name: "Driver",
    monthlyCents: 999,
    annualCents: 9990,
    rendersPerMonth: 100,
    variants: 1,
    hd: false,
    priority: false,
    logo: false,
    commercial: false,
    detail: "100 renders a month.",
  },
  pro: {
    id: "pro",
    name: "Pro",
    monthlyCents: 1999,
    annualCents: 19990,
    rendersPerMonth: 300,
    variants: 2,
    hd: true,
    priority: true,
    logo: false,
    commercial: false,
    detail: "300 renders a month, HD downloads, two versions, and priority.",
  },
  business: {
    id: "business",
    name: "Business",
    monthlyCents: 4900,
    annualCents: 49000,
    rendersPerMonth: 1000,
    variants: 2,
    hd: true,
    priority: true,
    logo: true,
    commercial: true,
    detail: "1,000 renders a month, logo and fleet wraps, and commercial use.",
  },
}

export const TOPUP = {
  id: "topup_25",
  renders: 25,
  amountCents: 499,
  name: "25 extra renders",
  detail: "One-time top-up after the monthly allowance. It does not renew.",
} as const

/** B2B embed and lead inbox. Checkout stays off until a shop price is configured. */
export const SHOP_PLAN = {
  id: "shop",
  name: "Shop",
  detail: "Embed, shop page, and the lead inbox. This is not a Driver, Pro, or Business subscription.",
} as const

export const HD_EDGE = 2560
/** Uploads are stored no larger than this so a render does not start from a multi-megapixel original. */
export const UPLOAD_EDGE = 1536
export const STANDARD_EDGE = 1600
/** Long edge for a free or guest render. About 1024 covers a 390px phone at 2x. */
export const PHONE_EDGE = 1024

export type OutputTier = "phone" | "hd"

/** Free and guest renders stay on the same model at phone size. Paid HD can ask for a larger frame. */
export function renderOutput(hd: boolean) {
  if (hd) {
    return {
      tier: "hd" as const,
      quality: "high" as const,
      longEdge: 1536,
      geminiSize: "2K" as const,
    }
  }
  return {
    tier: "phone" as const,
    quality: "medium" as const,
    longEdge: PHONE_EDGE,
    geminiSize: "1K" as const,
  }
}

export function getPlan(id: string | null | undefined): Plan | null {
  if (id === "driver" || id === "pro" || id === "business") return PLANS[id]
  return null
}

export function planAmount(plan: Plan, interval: "month" | "year") {
  return interval === "year" ? plan.annualCents : plan.monthlyCents
}

export function money(cents: number) {
  return `$${(cents / 100).toFixed(2)}`
}

