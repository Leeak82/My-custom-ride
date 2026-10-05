"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { Check, LocateFixed, MapPin, Phone } from "lucide-react"
import { Button } from "@/components/ui/button"
import { formatMiles, normalizePostal, phoneHref } from "@/lib/shops/geo"
import type { ShopHit } from "@/lib/shops/types"
import { keepQuoteShop, quoteShopOf, toggleQuoteShop, type QuoteShop } from "@/lib/quote-flow"

export const SHOP_ZIP_KEY = "mcr-shop-zip"
export const SHOP_GEO_KEY = "mcr-shop-geo"

const FIRST_SHOPS = 4

export function ShopPanel({
  zip,
  onZip,
  onCity,
  kind,
  selected = null,
  onSelect,
  onQuote,
  children,
}: {
  zip: string
  onZip: (zip: string) => void
  onCity?: (city: string) => void
  kind: string
  selected?: QuoteShop | null
  onSelect?: (shop: QuoteShop | null) => void
  /** Shown on the render step only: moves on to the quote step. */
  onQuote?: () => void
  /** The inline quote form, shown under the list once a shop is picked. */
  children?: ReactNode
}) {
  const [shops, setShops] = useState<ShopHit[] | null>(null)
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const [locateNote, setLocateNote] = useState("")
  const [showAll, setShowAll] = useState(false)
  const skipZip = useRef(false)

  async function applyResult(response: Response) {
    const body = await response.json()
    if (!response.ok) throw new Error(body.error?.message || "Shop search failed")
    const found = (body.shops ?? []) as ShopHit[]
    setShops(found)
    setNote(typeof body.note === "string" ? body.note : "")
    const city = found.find((shop) => shop.city && !/\d/.test(shop.city))?.city || body.place?.city
    if (city) onCity?.(city)
    setShowAll(false)
    if (selected && !keepQuoteShop(selected, found)) onSelect?.(null)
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

  const visible = shops ? (showAll ? shops : shops.slice(0, FIRST_SHOPS)) : []
  // A picked shop stays visible even when it sits past the first few results.
  const pickedHidden = shops && selected && !visible.some((shop) => shop.id === selected.id) ? shops.find((shop) => shop.id === selected.id) : null
  const listed = pickedHidden ? [...visible, pickedHidden] : visible

  return (
    <section className="grid gap-3 rounded-2xl border border-white/10 bg-[#0c0d0f] p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-heading text-2xl tracking-wide uppercase">Get it built</h3>
        {shops?.length && note ? <p className="truncate text-xs text-muted-foreground">{note}</p> : null}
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
          inputMode="text"
          autoComplete="postal-code"
          maxLength={10}
        />
        <Button type="button" variant="outline" size="icon" className="size-11 shrink-0" disabled={busy} onClick={useLocation} aria-label="Use my location">
          <LocateFixed className="size-4 text-[#22E6FF]" aria-hidden />
        </Button>
        <Button type="submit" variant="outline" className="h-11 shrink-0" disabled={busy}>
          {busy ? "…" : "Find"}
        </Button>
      </form>
      {locateNote ? <p className="text-sm text-muted-foreground">{locateNote}</p> : null}
      {shops ? (
        shops.length ? (
          <>
            {onSelect && !selected ? <p className="text-xs text-muted-foreground">Tap a shop to get a quote.</p> : null}
            <ul className="grid gap-2 text-sm" aria-label="Nearby shops">
              {listed.map((shop) => {
                const picked = selected?.id === shop.id
                const call = shop.phone ? phoneHref(shop.phone) : ""
                return (
                  <li
                    key={shop.id}
                    className={`flex items-stretch gap-1 rounded-xl border transition-colors ${picked ? "border-[#C6FF00] bg-[#C6FF00]/[0.06] ring-1 ring-[#C6FF00]" : "border-white/10"}`}
                  >
                    <button
                      type="button"
                      className="flex min-h-16 min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left"
                      aria-pressed={picked}
                      disabled={!onSelect}
                      onClick={() => onSelect?.(toggleQuoteShop(selected, quoteShopOf(shop)))}
                    >
                      <span
                        aria-hidden
                        className={`grid size-6 shrink-0 place-items-center rounded-full border ${picked ? "border-[#C6FF00] bg-[#C6FF00] text-black" : "border-white/25"}`}
                      >
                        {picked ? <Check className="size-4" strokeWidth={3} /> : null}
                      </span>
                      <span className="grid min-w-0 gap-1">
                        <span className="truncate font-medium leading-tight">{shop.name}</span>
                        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                          {shop.distanceMiles != null ? <span className="shrink-0 text-foreground">{formatMiles(shop.distanceMiles)}</span> : null}
                          {shop.city ? <span className="truncate">{shop.city}</span> : null}
                          {shop.category ? <span className="shrink-0 rounded-full border border-white/15 px-1.5 py-px text-[10px] text-foreground">{shop.category}</span> : null}
                          {shop.partner ? <span className="shrink-0 rounded-full bg-[#C6FF00] px-1.5 py-px text-[10px] font-semibold text-black">Partner</span> : null}
                        </span>
                      </span>
                    </button>
                    <span className="flex shrink-0 items-center pr-1">
                      {call ? (
                        <a className="grid size-11 place-items-center rounded-full text-muted-foreground hover:text-foreground" href={call} aria-label={`Call ${shop.name}`}>
                          <Phone className="size-4" aria-hidden />
                        </a>
                      ) : null}
                      {shop.mapsUrl ? (
                        <a className="grid size-11 place-items-center rounded-full text-[#22E6FF]" href={shop.mapsUrl} target="_blank" rel="noreferrer" aria-label={`Map for ${shop.name}`}>
                          <MapPin className="size-4" aria-hidden />
                        </a>
                      ) : null}
                    </span>
                  </li>
                )
              })}
            </ul>
            {shops.length > FIRST_SHOPS && !showAll ? (
              <button type="button" className="min-h-11 text-sm text-muted-foreground underline" onClick={() => setShowAll(true)}>
                Show {shops.length - FIRST_SHOPS} more
              </button>
            ) : null}
          </>
        ) : (
          <div className="grid gap-1">
            <p className="text-sm">{note || "No shops within 100 miles yet."}</p>
            <Link href="/shops" className="inline-flex min-h-11 items-center text-sm underline">Know a shop? Invite them</Link>
          </div>
        )
      ) : null}
      {selected ? children : null}
      {onQuote ? (
        <Button type="button" className="h-12" onClick={onQuote}>
          Get a quote
        </Button>
      ) : null}
    </section>
  )
}
