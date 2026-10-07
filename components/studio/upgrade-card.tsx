"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { UPGRADE_PRICES, UPGRADE_PRIMARY, type UpgradeMoment } from "@/lib/upgrade-offer"
import { money } from "@/lib/plans"

const LIME = "#C6FF00"
const CYAN = "#22E6FF"

/** Same-screen upgrade at the paywall moment: their own before/after, prices, one button to Stripe. */
export function UpgradeCard({
  moment,
  render,
  onLater,
  checkout = startPlanCheckout,
}: {
  moment: UpgradeMoment
  render?: { imageUrl: string; beforeUrl: string } | null
  onLater: () => void
  checkout?: (planId: string) => Promise<CheckoutStep>
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState("")
  async function go() {
    setBusy(true)
    setNote("")
    const step = await checkout(UPGRADE_PRIMARY.id)
    if ("stripeUrl" in step) window.location.assign(step.stripeUrl)
    else if ("path" in step) router.push(step.path)
    else {
      setNote(step.error)
      setBusy(false)
    }
  }
  return (
    <section data-upgrade-card={moment} className="mx-auto grid w-full max-w-[412px] gap-3 rounded-3xl bg-black p-3 text-white" style={{ fontFamily: "var(--font-dm), ui-sans-serif, sans-serif" }}>
      {render ? (
        <div className="grid grid-cols-2 gap-1 overflow-hidden rounded-2xl">
          <figure className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={render.beforeUrl} alt="Your car before" className="aspect-[3/4] w-full object-cover" />
            <figcaption className="absolute left-2 top-2 rounded-full bg-black/70 px-2 text-[11px] uppercase tracking-wide">Before</figcaption>
          </figure>
          <figure className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={render.imageUrl} alt="Your build" className="aspect-[3/4] w-full object-cover" />
            <figcaption className="absolute left-2 top-2 rounded-full px-2 text-[11px] font-bold uppercase tracking-wide text-black" style={{ background: LIME }}>After</figcaption>
          </figure>
        </div>
      ) : null}
      <h2 className="font-heading text-[2rem] uppercase leading-none" style={{ fontFamily: "var(--font-anton), 'Arial Narrow', sans-serif", color: LIME }}>
        {moment === "last_render" ? "Keep building" : "Out of free renders"}
      </h2>
      <p className="text-sm text-white/80">Try every wheel, wrap and drop on your own car.</p>
      <ul className="grid grid-cols-2 gap-2">
        {UPGRADE_PRICES.map((plan) => (
          <li key={plan.id} className="rounded-xl border px-3 py-2" style={{ borderColor: plan.id === UPGRADE_PRIMARY.id ? LIME : CYAN }}>
            <p className="text-xs uppercase tracking-wide" style={{ color: plan.id === UPGRADE_PRIMARY.id ? LIME : CYAN }}>{plan.name}</p>
            <p className="font-heading text-xl leading-tight" style={{ fontFamily: "var(--font-anton), 'Arial Narrow', sans-serif" }}>{plan.price}</p>
            <p className="text-xs text-white/60">{plan.renders}</p>
          </li>
        ))}
      </ul>
      <button type="button" disabled={busy} onClick={() => void go()} className="h-12 w-full rounded-full text-base font-bold text-black disabled:opacity-60" style={{ background: LIME }}>
        {busy ? "Opening checkout…" : `Get ${UPGRADE_PRIMARY.name} · ${money(UPGRADE_PRIMARY.monthlyCents)}/mo`}
      </button>
      {note ? <p role="alert" className="text-center text-sm" style={{ color: CYAN }}>{note}</p> : null}
      <button type="button" onClick={onLater} className="mx-auto min-h-11 text-sm underline" style={{ color: CYAN }}>
        Maybe later
      </button>
    </section>
  )
}

export type CheckoutStep = { stripeUrl: string } | { path: string } | { error: string }

/** Uses the existing /api/checkout (Stripe Checkout with the PLANS prices). */
export async function startPlanCheckout(planId: string): Promise<CheckoutStep> {
  try {
    const response = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planId, interval: "month" }),
    })
    const payload = await response.json().catch(() => null)
    if (response.status === 401) return { path: "/login?next=/pricing" }
    if (response.ok && payload?.url) return { stripeUrl: payload.url }
    // Dev demo billing has its own grant flow on the pricing page.
    if (response.ok && payload?.demo) return { path: "/pricing" }
    return { error: payload?.error?.message || "Checkout failed. Try again." }
  } catch {
    return { error: "Checkout failed. Try again." }
  }
}
