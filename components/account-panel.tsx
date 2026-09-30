"use client"

import { useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export function AccountPanel() {
  const params = useSearchParams()
  const [email, setEmail] = useState("")
  const [devLink, setDevLink] = useState("")
  const [message, setMessage] = useState("")
  const [session, setSession] = useState<{
    user: { email: string } | null
    credits?: { paidCredits: number; freeRemaining: number }
    google?: boolean
  } | null>(null)

  async function refresh() {
    const response = await fetch("/api/session")
    setSession(await response.json())
  }

  useEffect(() => {
    void refresh()
    const sessionId = params.get("session_id")
    if (params.get("checkout") === "success" && sessionId) {
      void fetch("/api/checkout/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId }),
      }).then(async (response) => {
        const body = await response.json()
        setMessage(response.ok ? "Payment confirmed. Credits are on the account." : body.error?.message)
        await refresh()
      })
    }
    if (params.get("error") === "link") setMessage("That sign-in link expired. Request another.")
    if (params.get("error") === "google") setMessage("Google sign-in is not configured, or the attempt was rejected.")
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
          <p className="mt-1 text-sm text-[var(--muted-ink)]">
            {session.credits?.freeRemaining ?? 0} free renders left on this device · {session.credits?.paidCredits ?? 0} paid credits
          </p>
          <Button
            type="button"
            variant="outline"
            className="mt-3 h-11"
            onClick={() => void fetch("/api/auth/logout", { method: "POST" }).then(() => refresh())}
          >
            Sign out
          </Button>
        </div>
      ) : (
        <form onSubmit={(event) => void sendLink(event)} className="grid gap-3">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="h-11" autoComplete="email" />
          <Button type="submit" className="h-11">Email me a sign-in link</Button>
          {session?.google ? (
            <a href="/api/auth/google" className="inline-flex h-11 items-center justify-center rounded-lg border">
              Continue with Google
            </a>
          ) : (
            <p className="text-sm text-[var(--muted-ink)]">Google sign-in stays off until client credentials are set.</p>
          )}
        </form>
      )}
      {message ? <p role="status">{message}</p> : null}
      {devLink ? (
        <p className="rounded-xl bg-white p-3 text-sm break-all">
          Dev inbox: <a className="underline" href={devLink}>{devLink}</a>
        </p>
      ) : null}
    </div>
  )
}
