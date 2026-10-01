import type { Metadata } from "next"
import { prisma } from "@/lib/db"
import { ensureReady } from "@/lib/bootstrap"
import { SiteFooter, SiteHeader } from "@/components/shell/site-chrome"

export const metadata: Metadata = { title: "Lead inbox", robots: { index: false } }

export default async function InboxPage({
  searchParams,
}: {
  searchParams: Promise<{ key?: string }>
}) {
  const { key } = await searchParams
  const expected = process.env.SHOP_INBOX_KEY
  const allowed = expected ? key === expected : process.env.NODE_ENV !== "production"
  return (
    <>
      <SiteHeader />
      <main id="content" className="mx-auto max-w-6xl px-4 py-12">
        <h1 className="text-5xl">Lead inbox</h1>
        {!allowed ? (
          <p className="mt-4">Set SHOP_INBOX_KEY and open this page with ?key=.</p>
        ) : (
          <Inbox />
        )}
      </main>
      <SiteFooter />
    </>
  )
}

async function Inbox() {
  await ensureReady()
  const leads = await prisma.lead.findMany({ orderBy: { createdAt: "desc" }, take: 50, include: { render: true } })
  const shops = await prisma.shop.findMany({ orderBy: { name: "asc" } })
  const rewarded = shops.filter((shop) => shop.businessMonthsEarned > 0)
  return (
    <>
      <h2 className="mt-8 text-2xl">Referral months</h2>
      {rewarded.length ? (
        <ul className="mt-3 grid gap-2 text-sm">
          {rewarded.map((shop) => (
            <li key={shop.slug}>{shop.name}: {shop.businessMonthsEarned} free Business {shop.businessMonthsEarned === 1 ? "month" : "months"} from paying customers.</li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-[var(--muted-ink)]">No shop referral months yet. A paying subscriber from a shop invite earns one free month of Business.</p>
      )}
      {!leads.length ? <p className="mt-6">No quote requests yet.</p> : (
        <ul className="mt-6 grid gap-3">
          {leads.map((lead) => (
            <li key={lead.id} className="rounded-2xl border bg-white p-4 text-sm">
              <div className="font-medium">{lead.name} · {lead.car} · {lead.zip}</div>
              <div>{lead.email || lead.phone} {lead.shopSlug ? `· ${lead.shopSlug}` : ""}</div>
              <div className="mt-1 text-[var(--muted-ink)]">{lead.modsJson}</div>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
