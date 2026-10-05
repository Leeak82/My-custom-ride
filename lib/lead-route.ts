import { ensureReady } from "@/lib/bootstrap"
import { equalsFold } from "@/lib/database-url"
import { prisma } from "@/lib/db"
import { sendResend } from "@/lib/mail"
import { isDemoShop } from "@/lib/shops/rank"

const AUSTIN_ZIP = /^787\d{2}$/

const CATEGORY_TAGS: Record<string, string[]> = {
  wheels: ["wheels"],
  mwheels: ["wheels"],
  wrap: ["wrap"],
  paint: ["wrap"],
  decal: ["wrap"],
  fleet: ["wrap"],
  tint: ["tint"],
}

export type LeadRoute = {
  shopSlug: string | null
  /** Who the request is for, for the success message. */
  shopName?: string | null
  emailed: boolean
  notice: string
}

/** A directory shop is not on My Custom Ride, so it cannot be emailed. The request is saved for it. */
export function directoryLeadRoute(shopName: string): LeadRoute {
  return {
    shopSlug: null,
    shopName,
    emailed: false,
    notice: `${shopName} isn't on My Custom Ride yet, so it wasn't sent to them. Contact them to book. Your request is saved.`,
  }
}

export async function routeLead(input: {
  shopSlug?: string | null
  category: string
  zip: string
  name: string
  email: string
  phone: string
  car: string
  summary: string
}): Promise<LeadRoute> {
  await ensureReady()
  if (input.shopSlug) {
    const shop = await prisma.shop.findFirst({ where: { slug: equalsFold(input.shopSlug), active: true } })
    if (!shop || isDemoShop(shop)) {
      return {
        shopSlug: null,
        emailed: false,
        notice: "No partner shop is in your area yet. The request is saved, and it was not sent to a shop.",
      }
    }
    const emailed = await emailShop(shop.notifyEmail, shop.name, input)
    return {
      shopSlug: shop.slug,
      shopName: shop.name,
      emailed,
      notice: emailed
        ? `Sent to ${shop.name}.`
        : `Saved for ${shop.name}. Email is not configured, so the shop was not notified.`,
    }
  }

  const shops = await prisma.shop.findMany({ where: { active: true } })
  const matches = shops.filter(
    (shop) => !isDemoShop(shop) && shopCovers(shop.categories, input.category) && shopServesZip(shop.city, input.zip),
  )
  if (!matches.length) {
    return {
      shopSlug: null,
      emailed: false,
      notice: "No partner shop is in your area yet. The request is saved, and it was not sent to a shop.",
    }
  }
  let emailed = false
  for (const shop of matches) {
    if (await emailShop(shop.notifyEmail, shop.name, input)) emailed = true
  }
  const names = matches.map((shop) => shop.name).join(", ")
  return {
    shopSlug: matches[0].slug,
    shopName: names,
    emailed,
    notice: emailed
      ? `Sent to ${names}.`
      : `A partner shop is in range (${names}), but email is not configured, so they were not notified. The request is saved.`,
  }
}

function shopCovers(categories: string, renderCategory: string) {
  const tags = categories.split(",").map((item) => item.trim()).filter(Boolean)
  const wanted = CATEGORY_TAGS[renderCategory]
  if (!wanted) return false
  return wanted.some((tag) => tags.includes(tag))
}

function shopServesZip(city: string, zip: string) {
  if (/austin/i.test(city) && AUSTIN_ZIP.test(zip.slice(0, 5))) return true
  return false
}

async function emailShop(
  to: string,
  shopName: string,
  input: { name: string; email: string; phone: string; car: string; zip: string; summary: string },
) {
  if (!to) return false
  const result = await sendResend({
    to,
    subject: `Quote request for ${shopName}`,
    text: [
      `${input.name} asked ${shopName} about a My Custom Ride preview.`,
      `Car: ${input.car}`,
      `ZIP: ${input.zip}`,
      input.email ? `Email: ${input.email}` : "",
      input.phone ? `Phone: ${input.phone}` : "",
      `Parts: ${input.summary}`,
    ]
      .filter(Boolean)
      .join("\n"),
  })
  return result === "email"
}
