import type { Metadata } from "next"
import { appUrl } from "@/lib/config"
import { SiteFooter, SiteHeader } from "@/components/shell/site-chrome"

export const metadata: Metadata = {
  title: "For shops",
  description: "An embeddable visualizer that sends quote requests to your shop.",
}

export default function ShopsPage() {
  const origin = appUrl()
  const snippet = `<iframe src="${origin}/embed/northline" title="Northline visualizer" style="width:100%;height:820px;border:0;border-radius:16px"></iframe>`
  return (
    <>
      <SiteHeader />
      <main id="content" className="mx-auto max-w-6xl px-4 py-12">
        <h1 className="max-w-3xl text-5xl leading-none">A visualizer your shop can put on its site.</h1>
        <p className="mt-4 max-w-2xl text-lg text-[var(--muted-ink)]">
          Wrap, tint, and wheel shops already pay for quote leads. CAR-MODz stores the name, contact, ZIP, car, selected parts, and the render. Shop mode is its own B2B plan, separate from Driver, Pro, and Business. Checkout opens when STRIPE_SHOP_PRICE_ID is set. No price is listed here. A customer who joins from a shop invite and becomes a paying subscriber earns that shop one free month of the Business plan: 1,000 renders, logo, and commercial use. Demo plans do not count. Northline&apos;s invite link is {origin}/invite/shop/northline.
        </p>
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          <a href="/shop/northline" className="rounded-3xl border border-[var(--line)] bg-white p-6">
            <h2 className="text-2xl">Northline Tint & Wrap</h2>
            <p className="mt-2 text-[var(--muted-ink)]">A seeded Austin shop page. Leads are tagged northline.</p>
          </a>
          <a href="/shops/inbox" className="rounded-3xl border border-[var(--line)] bg-white p-6">
            <h2 className="text-2xl">Lead inbox</h2>
            <p className="mt-2 text-[var(--muted-ink)]">Local demo inbox. Set SHOP_INBOX_KEY before you deploy.</p>
          </a>
        </div>
        <h2 className="mt-12 text-3xl">Embed</h2>
        <pre className="mt-4 overflow-x-auto rounded-2xl bg-[var(--ink)] p-4 text-sm text-[var(--paper)]">{snippet}</pre>
        <p className="mt-3 text-sm text-[var(--muted-ink)]">
          Or load {origin}/embed.js with data-shop=&quot;northline&quot;.
        </p>
      </main>
      <SiteFooter />
    </>
  )
}
