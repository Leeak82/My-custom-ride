import type { Metadata } from "next"
import { prisma } from "@/lib/db"
import { formatQuoteMods } from "@/lib/leads"
import { ensureReady } from "@/lib/bootstrap"
import { SiteFooter, SiteHeader } from "@/components/shell/site-chrome"

export const metadata: Metadata = { title: "Lead inbox", robots: { index: false } }

export const dynamic = "force-dynamic"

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
          <p className="mt-4">This inbox is locked. Open it with the private key from your shop setup.</p>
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
  if (!leads.length) return <p className="mt-6">No quote requests yet.</p>
  return (
    <ul className="mt-6 grid gap-3">
      {leads.map((lead) => (
        <li key={lead.id} className="rounded-2xl border bg-card p-4 text-sm">
          <div className="font-medium">{lead.name} · {lead.car} · {lead.zip}</div>
          <div>{lead.email || lead.phone} {lead.shopSlug ? `· ${lead.shopSlug}` : lead.shopName ? `· ${lead.shopName} (not on MCR)` : ""}</div>
          <div className="mt-1 text-[var(--muted-ink)]">{formatQuoteMods(lead.modsJson) || lead.modsJson}</div>
        </li>
      ))}
    </ul>
  )
}
