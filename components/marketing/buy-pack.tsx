"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"

export function BuyPack({ packId, stripe }: { packId: string; stripe: boolean }) {
  const router = useRouter()
  const [message, setMessage] = useState("")

  async function buy() {
    setMessage("")
    const response = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ packId }),
    })
    const body = await response.json()
    if (response.status === 401) {
      router.push("/account?next=/pricing")
      return
    }
    if (!response.ok) {
      setMessage(body.error?.message || "Checkout failed")
      return
    }
    if (body.demo) {
      const granted = await fetch("/api/checkout/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packId }),
      })
      const demoBody = await granted.json()
      if (!granted.ok) {
        setMessage(demoBody.error?.message || "Demo pack failed")
        return
      }
      setMessage(`Demo pack added ${demoBody.credits} credits. No card was charged.`)
      return
    }
    if (body.url) window.location.href = body.url
  }

  return (
    <div className="mt-6">
      <button type="button" onClick={() => void buy()} className="rounded-full bg-[var(--ink)] px-5 py-3 text-[var(--paper)]">
        {stripe ? "Buy with Stripe test mode" : "Add demo credits"}
      </button>
      {message ? <p className="mt-3 text-sm" role="status">{message}</p> : null}
    </div>
  )
}
