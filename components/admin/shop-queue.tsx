"use client"

import { useState } from "react"

type ShopRow = {
  slug: string
  name: string
  city: string
  zip: string
  approvalStatus: string | null
  active: boolean
  demo: boolean
}

export function ShopQueue({ shops }: { shops: ShopRow[] }) {
  const [rows, setRows] = useState(shops)
  const [error, setError] = useState("")

  async function decide(slug: string, decision: "approved" | "rejected") {
    setError("")
    const response = await fetch("/api/admin/shops", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug, decision }),
    })
    const body = await response.json().catch(() => null)
    if (!response.ok) {
      setError(body?.error?.message || "Could not update that shop.")
      return
    }
    setRows((current) => current.map((row) => (row.slug === slug ? { ...row, approvalStatus: decision, active: decision === "approved" } : row)))
  }

  if (!rows.length) return <p className="mt-6">No shop sign-ups yet.</p>
  return (
    <ul className="mt-6 grid gap-3">
      {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
      {rows.map((shop) => (
        <li key={shop.slug} className="grid gap-2 rounded-2xl border bg-card p-4 text-sm sm:grid-cols-[1fr_auto] sm:items-center">
          <div>
            <p className="font-medium">{shop.name}</p>
            <p className="text-[var(--muted-ink)]">{shop.city} {shop.zip} · {shop.approvalStatus || "legacy"}{shop.demo ? " · sample" : ""}</p>
          </div>
          <div className="flex gap-2">
            <button type="button" className="min-h-11 rounded-full border px-3" onClick={() => void decide(shop.slug, "approved")}>Approve</button>
            <button type="button" className="min-h-11 rounded-full border px-3" onClick={() => void decide(shop.slug, "rejected")}>Reject</button>
          </div>
        </li>
      ))}
    </ul>
  )
}
