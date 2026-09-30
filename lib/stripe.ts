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
