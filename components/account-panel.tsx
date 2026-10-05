"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { CreditSnapshot } from "@/lib/dto"
import { PLANS, money, type ConsumerPlanId } from "@/lib/plans"
import { googleSignInHref } from "@/lib/return-path"

export function AccountPanel() {
  const params = useSearchParams()
  const [email, setEmail] = useState("")
  const [devLink, setDevLink] = useState("")
  const [message, setMessage] = useState("")
  const [session, setSession] = useState<{
    user: { email: string } | null
    credits?: CreditSnapshot
    google?: boolean
    auth?: { email?: boolean; google?: boolean }
  } | null>(null)

  async function refresh() {
    const response = await fetch("/api/session")
    setSession(await response.json())
  }

  const queryNote =
    params.get("error") === "link"
      ? "That sign-in link expired. Request another."
      : params.get("error") === "google"
        ? "Google sign-in is not configured, or the attempt was rejected."
        : params.get("error") === "ref"
          ? "That invite link is not valid."
          : ""

  useEffect(() => {
    let cancel = false
    void fetch("/api/session")
      .then((response) => response.json())
      .then((body) => {
        if (!cancel) setSession(body)
      })
    const sessionId = params.get("session_id")
    if (params.get("checkout") === "success" && sessionId) {
      void fetch("/api/checkout/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId }),
      }).then(async (response) => {
        const body = await response.json()
        if (cancel) return
        setMessage(response.ok ? "Checkout confirmed. The plan or top-up is on the account." : body.error?.message)
        const again = await fetch("/api/session")
        if (!cancel) setSession(await again.json())
      })
    }
    return () => {
      cancel = true
    }
  }, [params])

  async function sendLink(event: React.FormEvent) {
    event.preventDefault()
    setMessage("")
    const response = await fetch("/api/auth/magic", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    })
    const body = await response.json()
    if (!response.ok) {
      setMessage(body.error?.message || "Could not send the link")
      return
    }
    if (body.devLink) {
      setDevLink(body.devLink)
      setMessage("No email provider is configured. Use the dev inbox link.")
    } else {
      setMessage("Check your email for the sign-in link.")
    }
  }

  return (
    <div className="grid max-w-lg gap-6">
      {session?.user ? (
        <div className="rounded-2xl border p-4">
          <p>Signed in as {session.user.email}</p>
          <AccountUsage credits={session.credits} />
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" variant="outline" className="h-11" onClick={() => void openPortal(setMessage, refresh)}>
              Manage billing
            </Button>
            <Link href="/referrals" className="inline-flex h-11 items-center justify-center rounded-lg border px-4">
              Referrals
            </Link>
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={() => void fetch("/api/auth/logout", { method: "POST" }).then(() => refresh())}
            >
              Sign out
            </Button>
          </div>
          {session.credits?.demoBilling ? (
            <DemoPlans onDone={async (note) => { setMessage(note); await refresh() }} />
          ) : null}
        </div>
      ) : (
        <div className="grid gap-3">
          {session?.google || session?.auth?.google ? (
            <a href={googleSignInHref(params.get("next"))} className="inline-flex h-11 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              Continue with Google
            </a>
          ) : (
            <p className="text-sm text-[var(--muted-ink)]">Google sign-in stays off until client credentials are set.</p>
          )}
          {session?.auth?.email ? (
            <form onSubmit={(event) => void sendLink(event)} className="grid gap-3">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="h-11" autoComplete="email" />
              <Button type="submit" variant={session?.google || session?.auth?.google ? "outline" : "default"} className="h-11">
                Email me a sign-in link
              </Button>
            </form>
          ) : null}
        </div>
      )}
      {message || queryNote ? <p role="status">{message || queryNote}</p> : null}
      {devLink ? (
        <p className="rounded-xl border border-[var(--line)] bg-card p-3 text-sm break-all">
          Dev inbox: <a className="underline" href={devLink}>{devLink}</a>
        </p>
      ) : null}
    </div>
  )
}

function AccountUsage({ credits }: { credits?: CreditSnapshot }) {
  if (!credits) return null
  const plan = credits.planName
    ? `${credits.planName}${credits.interval ? ` · ${credits.interval}` : ""} · ${credits.planRemaining} of ${credits.planAllowance} left this period`
    : "No paid plan yet"
  return (
    <div className="mt-2 grid gap-1 text-sm text-[var(--muted-ink)]">
      {credits.unlimited ? <p>Unlimited renders on this account.</p> : null}
      <p>{credits.introRemaining} of {credits.introAllowance} intro renders left. Those are phone-size. HD download is on Pro and Business.</p>
      <p>{plan}</p>
      <p>{credits.bonusRemaining} bonus renders from referrals. They are used after the plan allowance.</p>
      <p>{credits.topupRemaining} top-up renders. They do not renew.</p>
      {credits.cancelAtPeriodEnd ? <p>This plan is set to cancel.</p> : null}
      {credits.demoBilling ? <p>Billing on this server is a labeled demo until Stripe keys are set.</p> : null}
    </div>
  )
}

function DemoPlans({ onDone }: { onDone: (note: string) => Promise<void> }) {
  async function choose(body: { planId?: string; interval?: string; packId?: string; cancel?: boolean }) {
    const response = await fetch("/api/checkout/demo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
    const payload = await response.json()
    if (!response.ok) {
      await onDone(payload.error?.message || "Demo billing failed")
      return
    }
    await onDone(body.cancel ? "Demo plan canceled. No card was involved." : body.packId ? "Demo top-up added. No card was charged." : `Demo ${payload.planId} plan is active. No card was charged.`)
  }
  return (
    <div className="mt-4 grid gap-2">
      <p className="text-sm">Demo plans, because Stripe is not configured:</p>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(PLANS) as ConsumerPlanId[]).map((id) => (
          <Button key={id} type="button" variant="outline" className="h-11" onClick={() => void choose({ planId: id, interval: "month" })}>
            {PLANS[id].name} {money(PLANS[id].monthlyCents)}/mo
          </Button>
        ))}
        <Button type="button" variant="outline" className="h-11" onClick={() => void choose({ packId: "topup_25" })}>
          Top-up $4.99
        </Button>
        <Button type="button" variant="outline" className="h-11" onClick={() => void choose({ cancel: true })}>
          Cancel demo plan
        </Button>
      </div>
    </div>
  )
}

async function openPortal(setMessage: (value: string) => void, refresh: () => Promise<void>) {
  const response = await fetch("/api/billing/portal", { method: "POST" })
  const body = await response.json()
  if (!response.ok) {
    setMessage(body.error?.message || "Could not open billing")
    return
  }
  if (body.url) {
    window.location.href = body.url
    return
  }
  setMessage(body.message || "Demo billing stays on this page.")
  await refresh()
}
