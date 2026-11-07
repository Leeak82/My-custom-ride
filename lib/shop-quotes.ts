import { isInsightsAdmin } from "@/lib/analytics"
import { prisma } from "@/lib/db"
import { ensureReady } from "@/lib/bootstrap"
import { JobError } from "@/lib/render-job"
import { customerQuoteStatus, formatQuotePrice, parseQuoteDraft, shopIsApproved } from "@/lib/quote-status"

export { customerQuoteStatus, shopIsApproved }

export async function reviewShopSignup(input: { email: string | null | undefined; slug: string; decision: "approved" | "rejected" }) {
  await ensureReady()
  if (!isInsightsAdmin(input.email)) throw new JobError(403, "forbidden", "Admin only.")
  if (input.decision !== "approved" && input.decision !== "rejected") {
    throw new JobError(400, "bad_decision", "Approve or reject the shop.")
  }
  const shop = await prisma.shop.findUnique({ where: { slug: input.slug } })
  if (!shop) throw new JobError(404, "missing_shop", "That shop is not signed up.")
  const approved = input.decision === "approved"
  // TODO: email the shop when an admin approves or rejects the sign-up. No mailer is wired for this decision.
  return prisma.shop.update({
    where: { slug: shop.slug },
    data: { approvalStatus: input.decision, active: approved },
  })
}

export async function listShopSignups() {
  await ensureReady()
  return prisma.shop.findMany({
    where: { approvalStatus: { in: ["pending", "approved", "rejected"] } },
    orderBy: { slug: "asc" },
    select: { slug: true, name: true, city: true, zip: true, approvalStatus: true, active: true, demo: true },
  })
}

async function approvedShop(userId: string) {
  await ensureReady()
  const shop = await prisma.shop.findUnique({ where: { ownerUserId: userId } })
  if (!shop || !shopIsApproved(shop)) {
    throw new JobError(403, "shop_required", "An approved shop can answer quote requests.")
  }
  return shop
}

export async function listQuotesForShop(userId: string) {
  const shop = await approvedShop(userId)
  const leads = await prisma.lead.findMany({
    where: { shopSlug: shop.slug },
    orderBy: { createdAt: "desc" },
    take: 50,
    include: { quote: true },
  })
  return leads.map((lead) => ({
    id: lead.id,
    car: lead.car,
    name: lead.name,
    email: lead.email,
    phone: lead.phone,
    zip: lead.zip,
    mods: lead.modsJson,
    status: lead.status,
    createdAt: lead.createdAt.toISOString(),
    quote: lead.quote
      ? { priceLabel: formatQuotePrice(lead.quote.priceCents), notes: lead.quote.notes, eta: lead.quote.eta }
      : null,
  }))
}

export async function respondToQuote(input: { userId: string; leadId: string; price?: unknown; notes?: unknown; eta?: unknown }) {
  const shop = await approvedShop(input.userId)
  const lead = await prisma.lead.findFirst({ where: { id: input.leadId, shopSlug: shop.slug } })
  if (!lead) throw new JobError(404, "missing_lead", "That request is not for this shop.")
  const parsed = parseQuoteDraft(input)
  if (!parsed.ok) throw new JobError(400, "bad_quote", parsed.message)
  // TODO: email the customer when a shop sends a quote. The existing mailer only notifies a shop about a new request.
  return prisma.shopQuote.upsert({
    where: { leadId: lead.id },
    create: { leadId: lead.id, shopSlug: shop.slug, priceCents: parsed.priceCents, notes: parsed.notes, eta: parsed.eta },
    update: { priceCents: parsed.priceCents, notes: parsed.notes, eta: parsed.eta },
  })
}

export async function quoteForCustomer(input: { leadId: string; deviceId: string; userId: string | null }) {
  await ensureReady()
  const lead = await prisma.lead.findFirst({
    where: {
      id: input.leadId,
      OR: input.userId ? [{ userId: input.userId }, { render: { deviceId: input.deviceId } }] : [{ render: { deviceId: input.deviceId } }],
    },
    include: { quote: true },
  })
  if (!lead) throw new JobError(404, "missing_lead", "That quote request is not on this account.")
  return {
    id: lead.id,
    status: lead.status,
    quote: lead.quote
      ? {
          priceCents: lead.quote.priceCents,
          priceLabel: formatQuotePrice(lead.quote.priceCents),
          notes: lead.quote.notes,
          eta: lead.quote.eta,
        }
      : null,
  }
}
