import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { QuotesApp } from "@/components/shops/quotes-app"
import { SiteFooter, SiteHeader } from "@/components/shell/site-chrome"
import { getActor } from "@/lib/actor"

export const metadata: Metadata = { title: "Shop quotes", robots: { index: false } }
export const dynamic = "force-dynamic"

export default async function ShopQuotesPage() {
  const actor = await getActor()
  if (!actor.user) redirect("/login?next=/shops/quotes")
  return (
    <>
      <SiteHeader />
      <main id="content" className="mx-auto max-w-3xl px-4 py-12">
        <h1 className="text-5xl leading-none">Quote requests</h1>
        <p className="mt-4 max-w-2xl text-[var(--muted-ink)]">Requests sent to your shop. Reply with a price, notes, and an ETA.</p>
        <QuotesApp />
      </main>
      <SiteFooter />
    </>
  )
}
