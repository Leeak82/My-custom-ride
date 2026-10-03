import type { Metadata } from "next"
import { stripeReady } from "@/lib/stripe"
import { SiteFooter, SiteHeader } from "@/components/shell/site-chrome"
import { PricingPlans } from "@/components/marketing/pricing-plans"

export const metadata: Metadata = {
  title: "Pricing",
  description: "Five renders after sign-in, then Driver, Pro, or Business. Annual is about two months free.",
}

export default function PricingPage() {
  const stripe = stripeReady()
  const shopCheckout = stripe && Boolean(process.env.STRIPE_SHOP_PRICE_ID)
  return (
    <>
      <SiteHeader />
      <main id="content" className="mx-auto max-w-6xl px-4 py-12">
        <h1 className="max-w-3xl text-5xl leading-none">Five renders, then a plan.</h1>
        <p className="mt-4 max-w-2xl text-lg text-[var(--muted-ink)]">
          Try one free render, then sign in for three more free renders at phone size. Pro and Business include an HD download. The saved file is not watermarked. A shared link still says Made with My Custom Ride. After that, Driver, Pro, and Business renew monthly or yearly.
        </p>
        {!stripe ? (
          <p className="mt-4 rounded-xl border border-[var(--line)] bg-card px-4 py-3 text-sm">
            Stripe test keys are not set. Checkout runs in a labeled demo that starts the same plan without a charge.
          </p>
        ) : (
          <p className="mt-4 rounded-xl border border-[var(--line)] bg-card px-4 py-3 text-sm">Stripe is in test mode until live keys are set.</p>
        )}
        <ul className="mt-8 grid gap-3 sm:grid-cols-3">
          {[
            ["Five intro renders", "After sign-in. All features, including HD, two versions, and fleet logos."],
            ["Monthly reset", "The allowance resets with the Stripe period. A $4.99 top-up covers 25 extra renders."],
            ["Cancel in the portal", "Stripe Customer Portal handles cancel and upgrade once a customer exists."],
          ].map(([title, copy]) => (
            <li key={title} className="rounded-2xl border border-[var(--line)] bg-card px-4 py-4">
              <p className="font-heading text-xl">{title}</p>
              <p className="mt-1 text-sm text-[var(--muted-ink)]">{copy}</p>
            </li>
          ))}
        </ul>
        <PricingPlans stripe={stripe} shopCheckout={shopCheckout} />
      </main>
      <SiteFooter />
    </>
  )
}

