import type { Metadata } from "next"
import { PACKS } from "@/lib/config"
import { stripeReady } from "@/lib/stripe"
import { SiteFooter, SiteHeader } from "@/components/shell/site-chrome"
import { BuyPack } from "@/components/marketing/buy-pack"

export const metadata: Metadata = {
  title: "Pricing",
  description: "Three free renders, then credit packs. No weekly subscription.",
}

export default function PricingPage() {
  const stripe = stripeReady()
  return (
    <>
      <SiteHeader />
      <main id="content" className="mx-auto max-w-6xl px-4 py-12">
        <h1 className="max-w-3xl text-5xl leading-none">Pay for renders, not a week you did not use.</h1>
        <p className="mt-4 max-w-2xl text-lg text-[var(--muted-ink)]">
          Three renders are free on this device. No account and no card. After that, buy a pack. Credits do not expire and there is no weekly renewal.
        </p>
        {!stripe ? (
          <p className="mt-4 rounded-xl bg-white px-4 py-3 text-sm">
            Stripe test keys are not set. Checkout runs in a labeled demo that grants the same credits without a charge.
          </p>
        ) : null}
        <ul className="mt-8 grid gap-3 sm:grid-cols-3">
          {[
            ["Three free renders", "On this device. No card to start."],
            ["One-time packs", "Credits do not expire and nothing renews weekly."],
            ["No invented ratings", "Fitment is not checked. Prices in the catalog are notes, not quotes."],
          ].map(([title, copy]) => (
            <li key={title} className="rounded-2xl border border-[var(--line)] bg-white/70 px-4 py-4">
              <p className="font-heading text-xl">{title}</p>
              <p className="mt-1 text-sm text-[var(--muted-ink)]">{copy}</p>
            </li>
          ))}
        </ul>
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {PACKS.map((pack) => (
            <article key={pack.id} className="rounded-3xl border border-[var(--line)] bg-white p-6">
              <h2 className="text-3xl">{pack.name}</h2>
              <p className="mt-2 text-4xl">${(pack.amountCents / 100).toFixed(2)}</p>
              <p className="mt-1 text-[var(--muted-ink)]">{pack.detail}. One credit, one edit.</p>
              <BuyPack packId={pack.id} stripe={stripe} />
            </article>
          ))}
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
