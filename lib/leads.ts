import { normalizePostal } from "@/lib/shops/geo"

export type LeadMod = {
  productId?: string
  label: string
  option?: string
  shopItemId?: string
  fromShop?: string
}

export type LeadInput = {
  name?: string
  email?: string
  phone?: string
  zip?: string
  car?: string
  renderId?: string
  shopSlug?: string
  /** A directory shop picked from nearby results. It is stored with the lead, never emailed. */
  shopName?: string
  mods?: LeadMod[]
}

export type LeadData = {
  name: string
  email: string
  phone: string
  zip: string
  car: string
  renderId: string
  shopSlug?: string
  shopName?: string
  mods: LeadMod[]
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function validateLead(input: LeadInput): { ok: true; data: LeadData } | { ok: false; message: string } {
  const name = (input.name ?? "").trim()
  const email = (input.email ?? "").trim()
  const phone = (input.phone ?? "").trim()
  const rawZip = (input.zip ?? "").trim()
  // US ZIP (kept as typed, ZIP+4 allowed) or a Canadian postal code, the same places the shop search covers.
  const postal = normalizePostal(rawZip)
  const zip = postal?.country === "CA" ? postal.code : rawZip
  const car = (input.car ?? "").trim()
  const renderId = (input.renderId ?? "").trim()
  const shopSlug = typeof input.shopSlug === "string" ? input.shopSlug.trim() : ""
  const shopName = typeof input.shopName === "string" ? input.shopName.trim().slice(0, 120) : ""

  if (name.length < 2 || name.length > 80) return { ok: false, message: "Add your name." }
  if (!/^\d{5}(-\d{4})?$/.test(zip) && postal?.country !== "CA") return { ok: false, message: "Use a 5-digit ZIP or postal code." }
  if (car.length < 2 || car.length > 80) return { ok: false, message: "Add the car, like 2019 Civic Si." }
  if (!renderId) return { ok: false, message: "Render a look before requesting a quote." }
  if (email && !EMAIL.test(email)) return { ok: false, message: "That email looks off." }
  const digits = phone.replace(/\D/g, "")
  if (phone && digits.length < 10) return { ok: false, message: "Use a 10-digit phone number." }
  if (!EMAIL.test(email) && digits.length < 10) {
    return { ok: false, message: "Add an email or a phone number." }
  }
  const mods = (Array.isArray(input.mods) ? input.mods : [])
    .filter((mod) => mod && typeof mod.label === "string" && mod.label.trim())
    .slice(0, 8)
    .map((mod) => ({
      productId: typeof mod.productId === "string" ? mod.productId.slice(0, 80) : undefined,
      label: mod.label.trim().slice(0, 120),
      option: mod.option?.trim().slice(0, 120),
      shopItemId: typeof mod.shopItemId === "string" && mod.shopItemId.trim() ? mod.shopItemId.trim().slice(0, 40) : undefined,
      fromShop: typeof mod.fromShop === "string" && mod.fromShop.trim() ? mod.fromShop.trim().slice(0, 80) : undefined,
    }))
  return {
    ok: true,
    data: { name, email, phone, zip, car, renderId, shopSlug: shopSlug || undefined, shopName: shopSlug ? undefined : shopName || undefined, mods },
  }
}

export function formatQuoteMods(modsJson: string) {
  try {
    const parsed = JSON.parse(modsJson) as Array<{ label?: string; option?: string; fromShop?: string }>
    return parsed
      .map((mod) => {
        const name = [mod.label, mod.option].filter(Boolean).join(" ")
        if (!name) return ""
        return mod.fromShop ? `${name} (From ${mod.fromShop})` : name
      })
      .filter(Boolean)
      .join(", ")
  } catch {
    return ""
  }
}
