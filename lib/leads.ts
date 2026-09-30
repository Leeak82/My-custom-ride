export type LeadMod = { productId?: string; label: string; option?: string }

export type LeadInput = {
  name?: string
  email?: string
  phone?: string
  zip?: string
  car?: string
  renderId?: string
  shopSlug?: string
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
  mods: LeadMod[]
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function validateLead(input: LeadInput): { ok: true; data: LeadData } | { ok: false; message: string } {
  const name = (input.name ?? "").trim()
  const email = (input.email ?? "").trim()
  const phone = (input.phone ?? "").trim()
  const zip = (input.zip ?? "").trim()
  const car = (input.car ?? "").trim()
  const renderId = (input.renderId ?? "").trim()
  const shopSlug = input.shopSlug?.trim()

  if (name.length < 2 || name.length > 80) return { ok: false, message: "Add your name." }
  if (!/^\d{5}(-\d{4})?$/.test(zip)) return { ok: false, message: "Use a 5-digit ZIP code." }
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
      productId: mod.productId,
      label: mod.label.trim().slice(0, 120),
      option: mod.option?.trim().slice(0, 120),
    }))
  return {
    ok: true,
    data: { name, email, phone, zip, car, renderId, shopSlug: shopSlug || undefined, mods },
  }
}
