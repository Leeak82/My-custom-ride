"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { formatMiles, normalizePostal, phoneHref } from "@/lib/shops/geo"
import type { ShopHit } from "@/lib/shops/types"

export const SHOP_ZIP_KEY = "mcr-shop-zip"
export const SHOP_GEO_KEY = "mcr-shop-geo"

export function ShopPanel({
  zip,
  onZip,
  onCity,
  kind,
  selectedShop = null,
  onPick,
  onQuote,
}: {
  zip: string
  onZip: (zip: string) => void
  onCity?: (city: string) => void
  kind: string
  selectedShop?: { slug: string; name: string } | null
  onPick?: (shop: { slug: string; name: string } | null) => void
  onQuote?: () => void
}) {
  const [shops, setShops] = useState<ShopHit[] | null>(null)
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const [locateNote, setLocateNote] = useState("")
  const skipZip = useRef(false)

  async function applyResult(response: Response) {
    const body = await response.json()
    if (!response.ok) throw new Error(body.error?.message || "Shop search failed")
    const found = (body.shops ?? []) as ShopHit[]
    setShops(found)
    setNote(typeof body.note === "string" ? body.note : "")
    const city = found.find((shop) => shop.city && !/\d/.test(shop.city))?.city || body.place?.city
    if (city) onCity?.(city)
    const stillThere = found.some((shop) => shop.partner && shop.id === selectedShop?.slug)
    if (selectedShop && !stillThere) onPick?.(null)
  }

  async function search(code = zip.trim()) {
    const postal = normalizePostal(code)
    if (!postal) {
      setShops([])
      setNote("Enter a ZIP or postal code.")
      return
    }
    window.localStorage.setItem(SHOP_ZIP_KEY, postal.code)
    window.localStorage.removeItem(SHOP_GEO_KEY)
    setLocateNote("")
    setBusy(true)
    try {
      const params = new URLSearchParams({ kind, zip: postal.code })
      await applyResult(await fetch(`/api/shops?${params}`))
    } catch {
      setShops([])
      setNote("Shop search is busy. Try again in a moment.")
    } finally {
      setBusy(false)
    }
  }

  async function searchCoords(lat: number, lon: number) {
    window.localStorage.setItem(SHOP_GEO_KEY, `${lat},${lon}`)
    window.localStorage.removeItem(SHOP_ZIP_KEY)
    setBusy(true)
    try {
      const params = new URLSearchParams({ kind, lat: String(lat), lon: String(lon) })
      await applyResult(await fetch(`/api/shops?${params}`))
    } catch {
      setShops([])
      setNote("Shop search is busy. Try again in a moment.")
    } finally {
      setBusy(false)
    }
  }

  function useLocation() {
    if (!navigator.geolocation) {
      setLocateNote("Location is off. Enter a ZIP instead.")
      return
    }
    setLocateNote("")
    setBusy(true)
    skipZip.current = true
    onZip("")
    navigator.geolocation.getCurrentPosition(
      (position) => {
        void searchCoords(position.coords.latitude, position.coords.longitude)
      },
      () => {
        setLocateNote("Location is off. Enter a ZIP instead.")
        setBusy(false)
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    )
  }

  const restored = useRef(false)
  useEffect(() => {
    if (restored.current) return
    restored.current = true
    const saved = window.localStorage.getItem(SHOP_ZIP_KEY)
    if (saved && normalizePostal(saved)) onZip(saved)
  }, [onZip])

  useEffect(() => {
    if (skipZip.current) {
      skipZip.current = false
      return
    }
    const postal = normalizePostal(zip.trim())
    if (postal) {
      const timer = window.setTimeout(() => { void search(postal.code) }, 400)
      return () => window.clearTimeout(timer)
    }
    const geo = window.localStorage.getItem(SHOP_GEO_KEY)
    if (!geo) return
    const [lat, lon] = geo.split(",").map(Number)
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return
    const timer = window.setTimeout(() => { void searchCoords(lat, lon) }, 400)
    return () => window.clearTimeout(timer)
    // search reads the latest kind. zip and kind are the triggers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zip, kind])

  const quoted = shops?.find((shop) => shop.partner && shop.id === selectedShop?.slug)

  return (
    <section className="grid gap-3 rounded-2xl border p-4">
      <div>
        <p className="font-heading text-xl">Get this built near you</p>
        <p className="text-sm text-muted-foreground">ZIP or your location, then a shop that can install this build.</p>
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
          placeholder="ZIP or postal code"
          aria-label="ZIP code"
          autoComplete="postal-code"
          maxLength={10}
        />
        <Button type="submit" variant="outline" className="h-11" disabled={busy}>
          {busy ? "…" : "Find shops"}
        </Button>
      </form>
      <Button type="button" variant="outline" className="h-11" disabled={busy} onClick={useLocation}>
        Use my location
      </Button>
      {locateNote ? <p className="text-sm text-muted-foreground">{locateNote}</p> : null}
      {shops?.length && note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
      {quoted ? <p className="text-sm">Quote goes to {quoted.name}.</p> : null}
      {shops ? (
        shops.length ? (
          <ul className="grid gap-2 text-sm">
            {shops.map((shop) => (
              <li key={shop.id} className="rounded-xl border px-3 py-2">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium leading-tight">{shop.name}</p>
                  {shop.partner ? <span className="shrink-0 rounded-full bg-[#C6FF00]/15 px-2 py-0.5 text-[11px]">Partner</span> : null}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {[shop.distanceMiles != null ? formatMiles(shop.distanceMiles) : "", shop.city].filter(Boolean).join(" · ")}
                </p>
                {shop.category ? <span className="mt-1 inline-flex rounded-full border px-2 py-0.5 text-[11px]">{shop.category}</span> : null}
                <div className="flex gap-3">
                  {shop.mapsUrl ? (
                    <a className="inline-flex min-h-11 items-center text-sm underline" href={shop.mapsUrl} target="_blank" rel="noreferrer">
                      Map
                    </a>
                  ) : null}
                  {shop.phone && phoneHref(shop.phone) ? (
                    <a className="inline-flex min-h-11 items-center text-sm underline" href={phoneHref(shop.phone)}>
                      Call
                    </a>
                  ) : null}
                </div>
                {shop.partner && onPick ? (
                  <button type="button" className="min-h-11 text-sm underline" onClick={() => onPick({ slug: shop.id, name: shop.name })}>
                    {selectedShop?.slug === shop.id ? "Showing this shop" : "Use this shop"}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <div className="grid gap-1">
            <p className="text-sm">{note || "No shops within 100 miles yet."}</p>
            <Link href="/shops" className="inline-flex min-h-11 items-center text-sm underline">Know a shop? Invite them</Link>
          </div>
        )
      ) : null}
      <Button
        type="button"
        className="h-11"
        onClick={() => {
          if (onQuote) onQuote()
          else document.getElementById("studio-quote")?.scrollIntoView({ behavior: "smooth", block: "start" })
        }}
      >
        Get a quote
      </Button>
    </section>
  )
}
