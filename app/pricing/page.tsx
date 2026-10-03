import type { Metadata } from "next"
import { demoBillingAllowed } from "@/lib/billing-mode"
import { stripeReady } from "@/lib/stripe"
import { SiteFooter, SiteHeader } from "@/components/shell/site-chrome"
import { PricingPlans } from "@/components/marketing/pricing-plans"
import { FREE_THEN_SIGN_IN } from "@/lib/guest-copy"

export const metadata: Metadata = {
  title: "Pricing",
  description: `${FREE_THEN_SIGN_IN}, then choose Driver, Pro, or Business. Annual is about two months free.`,
}

export default function PricingPage() {
  const stripe = stripeReady()
  const demo = demoBillingAllowed()
  const shopCheckout = stripe && Boolean(process.env.STRIPE_SHOP_PRICE_ID)
  return (
    <>
      <SiteHeader />
      <main id="content" className="mx-auto max-w-6xl px-4 py-12">
        <h1 className="max-w-3xl text-5xl leading-none">One free. Four more after login. Then a plan.</h1>
        <p className="mt-4 max-w-2xl text-lg text-[var(--muted-ink)]">
          Try one free render, then sign in for four more free renders at phone size. Pro and Business include an HD download. The saved file is not watermarked. A shared link still says Made with My Custom Ride. After that, Driver, Pro, and Business renew monthly or yearly.
        </p>
        {!stripe ? (
          <p className="mt-4 rounded-xl border border-[var(--line)] bg-card px-4 py-3 text-sm">
            {demo ? "Development demo checkout. No card is charged." : "Payments are temporarily unavailable. Please try again later."}
          </p>
        ) : (
          <p className="mt-4 rounded-xl border border-[var(--line)] bg-card px-4 py-3 text-sm">Checkout securely with Stripe.</p>
        )}
        <ul className="mt-8 grid gap-3 sm:grid-cols-3">
          {[
            ["Five total free renders", "One before login, four more after. Phone-size images, two versions, and fleet logos; paid Pro and Business add HD."],
            ["Monthly reset", "The allowance resets with the Stripe period. A $4.99 top-up covers 25 extra renders."],
            ["Cancel in the portal", "Stripe Customer Portal handles cancel and upgrade once a customer exists."],
          ].map(([title, copy]) => (
            <li key={title} className="rounded-2xl border border-[var(--line)] bg-card px-4 py-4">
              <p className="font-heading text-xl">{title}</p>
              <p className="mt-1 text-sm text-[var(--muted-ink)]">{copy}</p>
            </li>
          ))}
        </ul>
        <PricingPlans stripe={stripe} demo={demo} shopCheckout={shopCheckout} />
      </main>
      <SiteFooter />
    </>
  )
}

