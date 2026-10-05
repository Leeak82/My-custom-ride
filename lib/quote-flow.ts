import { validateLead } from "@/lib/leads"
import { normalizePostal } from "@/lib/shops/geo"
import type { ShopHit } from "@/lib/shops/types"

/** A shop the owner tapped in the quote list. Partners get the request by email; directory shops do not. */
export type QuoteShop = {
  id: string
  name: string
  partner: boolean
  city?: string | null
  phone?: string | null
  mapsUrl?: string | null
}

export type QuoteFields = { name: string; email: string; phone: string; zip: string; car: string }

export function quoteShopOf(hit: ShopHit): QuoteShop {
  return { id: hit.id, name: hit.name, partner: hit.partner, city: hit.city, phone: hit.phone ?? null, mapsUrl: hit.mapsUrl }
}

/** Tapping the selected card clears it; tapping another card selects that one. */
export function toggleQuoteShop(current: QuoteShop | null, next: QuoteShop): QuoteShop | null {
  return current?.id === next.id ? null : next
}

/** Keep the pick only while it is still in the latest results. */
export function keepQuoteShop(current: QuoteShop | null, shops: ShopHit[]): QuoteShop | null {
  if (!current) return null
  const hit = shops.find((shop) => shop.id === current.id)
  return hit ? quoteShopOf(hit) : null
}

/** The ZIP or postal code from the shop search, or "" when the owner searched by location (they type it in the form). */
export function quoteZip(searchZip: string) {
  const zip = searchZip.trim()
  if (/^\d{5}(-\d{4})?$/.test(zip)) return zip
  const postal = normalizePostal(zip)
  return postal?.country === "CA" ? postal.code : ""
}

/** The first thing missing before the request can be sent, or null when it is ready. Same rules as the API. */
export function quoteProblem(shop: QuoteShop | null, fields: QuoteFields): string | null {
  if (!shop) return "Tap a shop first."
  const checked = validateLead({ ...fields, renderId: "ready" })
  return checked.ok ? null : checked.message
}

/** What the API needs for the picked shop: a partner slug, or the directory shop's name. */
export function quoteTarget(shop: QuoteShop): { shopSlug?: string; shopName?: string } {
  return shop.partner ? { shopSlug: shop.id } : { shopName: shop.name }
}

/** Success copy. "Sent" only when the shop was actually emailed. */
export function quoteSuccess(shopName: string, delivered: boolean) {
  return delivered ? `Sent to ${shopName} ✓` : `Saved for ${shopName} ✓`
}
