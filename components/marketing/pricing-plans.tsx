"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { PLANS, SHOP_PLAN, TOPUP, money, type ConsumerPlanId } from "@/lib/plans"

export function PricingPlans({ stripe, shopCheckout, demo = false }: { stripe: boolean; shopCheckout: boolean; demo?: boolean }) {
  const [interval, setInterval] = useState<"month" | "year">("month")
  return (
    <div>
      <div className="mt-8 inline-flex rounded-full border border-[var(--line)] bg-card p-1" role="group" aria-label="Billing interval">
        <button type="button" aria-pressed={interval === "month"} className="min-h-11 rounded-full px-4 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground" onClick={() => setInterval("month")}>
          Monthly
        </button>
        <button type="button" aria-pressed={interval === "year"} className="min-h-11 rounded-full px-4 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground" onClick={() => setInterval("year")}>
          Annual · 2 months free
        </button>
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        {(Object.keys(PLANS) as ConsumerPlanId[]).map((id) => {
          const plan = PLANS[id]
          const cents = interval === "year" ? plan.annualCents : plan.monthlyCents
          return (
            <article key={id} className="rounded-3xl border border-[var(--line)] bg-card p-6">
              <h2 className="text-3xl">{plan.name}</h2>
              <p className="mt-2 text-4xl">{money(cents)}</p>
              <p className="mt-1 text-sm text-[var(--muted-ink)]">{interval === "year" ? "per year" : "per month"}</p>
              <p className="mt-3 text-[var(--muted-ink)]">{plan.detail}</p>
              <CheckoutButton
                stripe={stripe}
                demo={demo}
                label={stripe ? "Subscribe" : demo ? "Start demo plan" : "Payments unavailable"}
                body={{ planId: plan.id, interval }}
              />
            </article>
          )
        })}
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <article className="rounded-3xl border border-[var(--line)] bg-card p-6">
          <h2 className="text-3xl">{TOPUP.name}</h2>
          <p className="mt-2 text-4xl">{money(TOPUP.amountCents)}</p>
          <p className="mt-3 text-[var(--muted-ink)]">{TOPUP.detail} Features follow the active plan, or Driver if there is no plan.</p>
          <CheckoutButton stripe={stripe} demo={demo} label={stripe ? "Buy top-up" : demo ? "Add demo top-up" : "Payments unavailable"} body={{ packId: TOPUP.id }} />
        </article>
        <article className="rounded-3xl border border-[var(--line)] bg-card p-6">
          <h2 className="text-3xl">{SHOP_PLAN.name}</h2>
          <p className="mt-3 text-[var(--muted-ink)]">{SHOP_PLAN.detail} Checkout uses a separate Stripe price. No consumer price is listed here.</p>
          <a href="/shops" className="mt-6 inline-flex min-h-11 items-center rounded-full border border-[var(--line)] px-5">Shop mode</a>
          {shopCheckout ? (
            <CheckoutButton stripe={stripe} label="Open shop checkout" body={{ planId: "shop" }} />
          ) : null}
        </article>
      </div>
    </div>
  )
}

function CheckoutButton({
  stripe,
  demo = false,
  label,
  body,
}: {
  stripe: boolean
  demo?: boolean
  label: string
  body: { planId?: string; interval?: string; packId?: string }
}) {
  const router = useRouter()
  const [message, setMessage] = useState("")

  async function buy() {
    setMessage("")
    const response = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
    const payload = await response.json()
    if (response.status === 401) {
      router.push("/login?next=/pricing")
      return
    }
    if (!response.ok) {
      setMessage(payload.error?.message || "Checkout failed")
      return
    }
    if (payload.demo) {
      const granted = await fetch("/api/checkout/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      const demoBody = await granted.json()
      if (!granted.ok) {
        setMessage(demoBody.error?.message || "Demo billing failed")
        return
      }
      setMessage(
        body.packId
          ? `Demo top-up added ${demoBody.renders} renders. No card was charged.`
          : `Demo ${demoBody.planId} plan is active. No card was charged.`,
      )
      return
    }
    if (payload.url) window.location.href = payload.url
  }

  return (
    <div className="mt-6">
      <button type="button" disabled={!stripe && !demo} onClick={() => void buy()} className="min-h-11 rounded-full bg-primary px-5 text-primary-foreground">
        {label}
      </button>
      {demo && !stripe && body.planId !== "shop" ? <p className="mt-2 text-xs text-[var(--muted-ink)]">Labeled demo. Nothing is charged.</p> : null}
      {message ? <p className="mt-3 text-sm" role="status">{message}</p> : null}
    </div>
  )
}

