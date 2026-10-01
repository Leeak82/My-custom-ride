"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { googleSignInHref } from "@/lib/return-path"

type Mode = "form" | "sent" | "expired" | "error" | "soon" | "loading"

export function LoginPanel() {
  const params = useSearchParams()
  const [email, setEmail] = useState("")
  const [devLink, setDevLink] = useState("")
  const [note, setNote] = useState("")
  const [mode, setMode] = useState<Mode>("loading")
  const [methods, setMethods] = useState({ email: false, google: false, comingSoon: false })

  useEffect(() => {
    const error = params.get("error")
    let cancel = false
    void fetch("/api/session")
      .then((response) => response.json())
      .then((body) => {
        if (cancel) return
        if (body.user?.email) {
          window.location.href = "/dashboard"
          return
        }
        const auth = body.auth ?? { email: false, google: Boolean(body.google), comingSoon: !body.google }
        setMethods(auth)
        if (auth.comingSoon) {
          setMode("soon")
          if (error === "link") setNote("That sign-in link expired.")
          else if (error === "google") setNote("Google sign-in didn't go through.")
          else if (error === "ref") setNote("That invite link is not valid.")
          return
        }
        if (error === "link") {
          setMode("expired")
          setNote("That sign-in link expired. Request another.")
          return
        }
        if (error === "google") {
          setMode("error")
          setNote("Google sign-in didn't go through. Try again.")
          return
        }
        if (error === "ref") {
          setMode(auth.comingSoon ? "soon" : "error")
          setNote("That invite link is not valid.")
          return
        }
        setMode(auth.comingSoon ? "soon" : "form")
      })
      .catch(() => {
        if (!cancel) {
          setMode("error")
          setNote("Sign-in could not be loaded. Refresh the page and try again.")
        }
      })
    return () => {
      cancel = true
    }
  }, [params])

  async function sendLink(event: React.FormEvent) {
    event.preventDefault()
    setNote("")
    const response = await fetch("/api/auth/magic", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, next: params.get("next") || undefined }),
    })
    const body = await response.json()
    if (!response.ok) {
      setMode("error")
      setNote(body.error?.message || "The sign-in email could not be sent.")
      return
    }
    setDevLink(body.devLink || "")
    setMode("sent")
    setNote("Check your email for the sign-in link. It expires in 20 minutes.")
  }

  return (
    <div className="mx-auto grid w-full max-w-md gap-6">
      {mode === "loading" ? <p className="text-[var(--muted-ink)]">Loading sign-in…</p> : null}

      {mode === "soon" ? (
        <div className="rounded-[1.7rem] border border-[var(--line)] bg-card p-6">
          <h2 className="text-3xl">Sign-in is coming soon</h2>
          <p className="mt-3 text-[var(--muted-ink)]">You can look through plans or open the studio in the meantime.</p>
          {note ? <p className="mt-3 text-sm" role="status">{note}</p> : null}
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/pricing" className="inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-primary-foreground">See plans</Link>
            <Link href="/studio" className="inline-flex min-h-11 items-center rounded-full border border-[var(--line)] px-5">Open studio</Link>
            <Link href="/" className="inline-flex min-h-11 items-center px-2 underline">Home</Link>
          </div>
        </div>
      ) : null}

      {mode === "sent" ? (
        <div className="rounded-[1.7rem] border border-[var(--line)] bg-card p-6" role="status">
          <p className="sticker">Check your email</p>
          <h2 className="mt-4 text-3xl">The link is on its way</h2>
          <p className="mt-3 text-[var(--muted-ink)]">{note}</p>
          {devLink ? (
            <p className="mt-4 rounded-xl border border-[var(--line)] p-3 text-sm break-all">
              Dev inbox: <a className="underline" href={devLink}>{devLink}</a>
            </p>
          ) : null}
          <Button type="button" variant="outline" className="mt-6 h-11" onClick={() => { setMode("form"); setNote(""); setDevLink("") }}>
            Use a different email
          </Button>
        </div>
      ) : null}

      {mode === "expired" || mode === "error" || mode === "form" ? (
        <div className="rounded-[1.7rem] border border-[var(--line)] bg-card p-6">
          {mode === "expired" ? <p className="sticker">Link expired</p> : null}
          {mode === "error" ? <p className="sticker">Try again</p> : null}
          {note ? <p className="mt-4 text-sm" role="status">{note}</p> : null}
          {methods.google ? (
            <a href={googleSignInHref(params.get("next"))} className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-primary px-5 text-primary-foreground">
              Continue with Google
            </a>
          ) : null}
          {methods.email ? (
            <form onSubmit={(event) => void sendLink(event)} className="mt-4 grid gap-3">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="h-11" autoComplete="email" placeholder="you@email.com" />
              <Button type="submit" variant={methods.google ? "outline" : "default"} className="h-11">
                Email me a sign-in link
              </Button>
            </form>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
