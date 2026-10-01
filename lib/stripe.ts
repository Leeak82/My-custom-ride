import Stripe from "stripe"

let stripe: Stripe | null = null

export function getStripe() {
  const key = process.env.STRIPE_SECRET_KEY
  if (!key) return null
  stripe ??= new Stripe(key)
  return stripe
}

export function stripeReady() {
  return Boolean(process.env.STRIPE_SECRET_KEY)
}

export function periodBounds(source: {
  current_period_start?: number | null
  current_period_end?: number | null
  items?: { data?: Array<{ current_period_start?: number; current_period_end?: number }> } | null
}) {
  const item = source.items?.data?.[0]
  const start = source.current_period_start ?? item?.current_period_start ?? null
  const end = source.current_period_end ?? item?.current_period_end ?? null
  return {
    start: start ? new Date(start * 1000) : null,
    end: end ? new Date(end * 1000) : null,
  }
}
