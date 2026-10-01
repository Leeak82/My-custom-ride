"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import type { ShopHit } from "@/lib/shops"

export function ShopPanel({
  zip,
  onZip,
  onCity,
  kind,
}: {
  zip: string
  onZip: (zip: string) => void
  onCity?: (city: string) => void
  kind: string
}) {
  const [shops, setShops] = useState<ShopHit[] | null>(null)
  const [note, setNote] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  async function search() {
    setBusy(true)
    setError("")
    try {
      const params = new URLSearchParams({ kind })
      if (zip.trim()) params.set("zip", zip.trim())
      const response = await fetch(`/api/shops?${params}`)
      const body = await response.json()
      if (!response.ok) throw new Error(body.error?.message || "Shop search failed")
      setShops(body.shops)
      setNote(body.note)
      const city = (body.shops as ShopHit[]).find((shop) => shop.city && !/\d/.test(shop.city))?.city
      if (city) onCity?.(city)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Shop search failed")
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="grid gap-3 rounded-2xl border p-4">
      <div>
        <p className="font-heading text-xl">Shops near you</p>
        <p className="text-sm text-muted-foreground">Find shops near you that can install this build.</p>
      </div>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          void search()
        }}
      >
        <input
          className="h-11 w-0 min-w-0 flex-1 rounded-lg border bg-background px-3 text-sm"
          value={zip}
          onChange={(event) => onZip(event.target.value)}
          placeholder="ZIP"
          inputMode="numeric"
          aria-label="ZIP code"
        />
        <Button type="submit" variant="outline" className="h-11" disabled={busy}>
          {busy ? "…" : "Find shops"}
        </Button>
      </form>
      {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
      {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
      {shops ? (
        shops.length ? (
          <ul className="grid gap-2 text-sm">
            {shops.map((shop) => (
              <li key={shop.id} className="rounded-xl border px-3 py-2">
                <div className="font-medium">{shop.name}</div>
                <div className="text-xs text-muted-foreground">
                  {shop.partner ? "Partner" : "Nearby"}
                  {shop.city ? ` · ${shop.city}` : ""}
                  {shop.address ? ` · ${shop.address}` : ""}
                </div>
                {shop.mapsUrl ? (
                  <a className="text-xs underline" href={shop.mapsUrl} target="_blank" rel="noreferrer">
                    Map
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No shops found for that ZIP.</p>
        )
      ) : null}
      <Button
        type="button"
        className="h-11"
        onClick={() => document.getElementById("studio-quote")?.scrollIntoView({ behavior: "smooth", block: "start" })}
      >
        Get a quote
      </Button>
    </section>
  )
}
