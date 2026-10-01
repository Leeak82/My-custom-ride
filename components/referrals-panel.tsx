"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { trackClient } from "@/lib/track-client"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

type Summary = {
  code: string | null
  link: string | null
  invited: number
  joined: number
  earned: number
  earnedThisMonth: number
  monthlyCap: number
  rendersEarned: number
  bonusRemaining: number
  phone: string | null
  phoneVerified: boolean
  smsBody: string
}

export function ReferralsPanel() {
  const [summary, setSummary] = useState<Summary | null>(null)
  const [signedOut, setSignedOut] = useState(false)
  const [loading, setLoading] = useState(true)
  const [note, setNote] = useState("")
  const [phone, setPhone] = useState("")
  const [code, setCode] = useState("")
  const [devCode, setDevCode] = useState("")
  const [sent, setSent] = useState(false)
  const [copied, setCopied] = useState(false)

  async function refresh() {
    const response = await fetch("/api/referrals")
    const body = await response.json()
    if (response.status === 401 || body.signedOut) {
      setSignedOut(true)
      setSummary(null)
      return
    }
    if (!response.ok) {
      setNote(body.error?.message || "Could not load referrals.")
      return
    }
    setSignedOut(false)
    setSummary(body)
  }

  useEffect(() => {
    let cancel = false
    void fetch("/api/referrals")
      .then((response) => response.json().then((body) => ({ response, body })))
      .then(({ response, body }) => {
        if (cancel) return
        if (response.status === 401 || body.signedOut) {
          setSignedOut(true)
          setSummary(null)
          return
        }
        if (!response.ok) {
          setNote(body.error?.message || "Could not load referrals.")
          return
        }
        setSignedOut(false)
        setSummary(body)
      })
      .finally(() => {
        if (!cancel) setLoading(false)
      })
    return () => {
      cancel = true
    }
  }, [])

  async function share() {
    if (!summary?.link) return
    const payload = { title: "My Custom Ride", text: summary.smsBody, url: summary.link }
    if (typeof navigator.share === "function") {
      try {
        await navigator.share(payload)
        trackClient("referral_sent", { channel: "share" })
        setNote("Share sheet opened.")
        return
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return
      }
    }
    await navigator.clipboard.writeText(summary.link)
    trackClient("referral_sent", { channel: "share" })
    setNote("This browser has no share sheet. The link is copied.")
  }

  async function copyLink() {
    if (!summary?.link) return
    await navigator.clipboard.writeText(summary.link)
    trackClient("referral_sent", { channel: "copy" })
    setNote("Link copied.")
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  async function sendCode(event: React.FormEvent) {
    event.preventDefault()
    setNote("")
    setDevCode("")
    const response = await fetch("/api/phone/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone }),
    })
    const body = await response.json()
    if (!response.ok) {
      setNote(body.error?.message || "Could not send a code.")
      return
    }
    setSent(true)
    if (body.delivery === "dev" && body.devCode) {
      setDevCode(body.devCode)
      setNote("No SMS provider is configured. Use the labeled dev code.")
      return
    }
    setNote("Code sent by text.")
  }

  async function checkCode(event: React.FormEvent) {
    event.preventDefault()
    setNote("")
    const response = await fetch("/api/phone/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone, code }),
    })
    const body = await response.json()
    if (!response.ok) {
      setNote(body.error?.message || "That code did not work.")
      return
    }
    setDevCode("")
    setNote("Phone verified.")
    await refresh()
  }

  if (loading) return <p>Loading referrals…</p>
  if (signedOut) {
    return (
      <p>
        <Link href="/account" className="underline">Sign in</Link> to get an invite link. A friend who verifies a phone and finishes a render earns 5 bonus renders for each of you.
      </p>
    )
  }
  if (!summary?.link || !summary.code) return <p role="status">{note || "Could not load referrals."}</p>

  const smsHref = `sms:?&body=${encodeURIComponent(summary.smsBody)}`

  return (
    <div className="grid max-w-lg gap-6">
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Invited" value={summary.invited} />
        <Stat label="Joined" value={summary.joined} />
        <Stat label="Earned" value={summary.earned} />
      </div>
      <p className="text-sm text-[var(--muted-ink)]">
        {summary.rendersEarned} bonus renders earned in total. {summary.bonusRemaining} are still unused. This month: {summary.earnedThisMonth} of {summary.monthlyCap} rewarded invites.
      </p>
      <div className="rounded-2xl border bg-card p-4">
        <p className="text-sm text-[var(--muted-ink)]">Your code</p>
        <p className="mt-1 font-heading text-3xl tracking-wide">{summary.code}</p>
        <p className="mt-2 break-all text-sm">{summary.link}</p>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <Button type="button" className="h-11" onClick={() => void share()}>Share</Button>
          <Button type="button" variant="outline" className="h-11" onClick={() => void copyLink()}>{copied ? "Copied!" : "Copy link"}</Button>
          <a href={smsHref} className="inline-flex h-11 items-center justify-center rounded-lg border px-4" onClick={() => trackClient("referral_sent", { channel: "sms" })}>Text the link</a>
        </div>
      </div>
      <div className="rounded-2xl border bg-card p-4">
        <h2 className="text-xl">Phone</h2>
        {summary.phoneVerified ? (
          <p className="mt-2 text-sm text-[var(--muted-ink)]">Verified {mask(summary.phone)}. Bonus renders pay out after a referred friend verifies a phone and finishes their first render.</p>
        ) : (
          <form onSubmit={(event) => void (sent ? checkCode(event) : sendCode(event))} className="mt-3 grid gap-3">
            <Label htmlFor="phone">Mobile number</Label>
            <Input id="phone" type="tel" required autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className="h-11" placeholder="555 010 0142" />
            {sent ? (
              <>
                <Label htmlFor="sms-code">Code</Label>
                <Input id="sms-code" inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={(event) => setCode(event.target.value)} className="h-11" />
              </>
            ) : null}
            <Button type="submit" className="h-11">{sent ? "Verify phone" : "Send code"}</Button>
          </form>
        )}
        {devCode ? (
          <p className="mt-3 rounded-xl border border-[var(--line)] bg-black/40 p-3 text-sm">Dev code: {devCode}. No text was sent.</p>
        ) : null}
      </div>
      {note ? <p role="status">{note}</p> : null}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border bg-card p-3 text-center">
      <div className="font-heading text-3xl">{value}</div>
      <div className="text-sm text-[var(--muted-ink)]">{label}</div>
    </div>
  )
}

function mask(phone: string | null) {
  if (!phone) return ""
  return `••• ${phone.slice(-4)}`
}
