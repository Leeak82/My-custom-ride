"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import type { ShopHit } from "@/lib/shops"

export function ShopPanel({
  zip,
  onZip,
  onCity,
  kind,
  selectedShop = null,
  onPick,
}: {
  zip: string
  onZip: (zip: string) => void
  onCity?: (city: string) => void
  kind: string
  selectedShop?: { slug: string; name: string } | null
  onPick?: (shop: { slug: string; name: string }) => void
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
      const found = body.shops as ShopHit[]
      setShops(found)
      setNote(body.note)
      const city = found.find((shop) => shop.city && !/\d/.test(shop.city))?.city
      if (city) onCity?.(city)
      const zipCode = zip.trim().slice(0, 5)
      const match = found.find((shop) => shop.partner && shop.zip === zipCode)
      if (match) onPick?.({ slug: match.id, name: match.name })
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
      {selectedShop ? <p className="text-sm">Showing parts from {selectedShop.name}.</p> : null}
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
                {shop.partner && onPick ? (
                  <button type="button" className="mt-1 min-h-11 text-sm underline" onClick={() => onPick({ slug: shop.id, name: shop.name })}>
                    {selectedShop?.slug === shop.id ? "Showing this shop" : "Use this shop"}
                  </button>
                ) : null}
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
