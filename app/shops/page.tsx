import type { Metadata } from "next"
import Link from "next/link"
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
      <main id="content" className="mx-auto min-w-0 max-w-6xl px-4 py-12">
        <h1 className="max-w-3xl text-5xl leading-none">A visualizer your shop can put on its site.</h1>
        <p className="mt-4 max-w-2xl text-lg text-[var(--muted-ink)]">
          Wrap, tint, and wheel shops already pay for quote leads. My Custom Ride stores the name, contact, ZIP, car, selected parts, and the render. Shop mode is its own B2B plan, separate from Driver, Pro, and Business. Shop checkout is not open yet. No monthly price is listed.
        </p>
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          <Link href="/shop/northline" className="rounded-3xl border border-[var(--line)] bg-card p-6">
            <h2 className="text-2xl">Northline Tint & Wrap</h2>
            <p className="mt-2 text-[var(--muted-ink)]">A seeded Austin shop page. Leads are tagged northline.</p>
          </Link>
          <Link href="/shops/inbox" className="rounded-3xl border border-[var(--line)] bg-card p-6">
            <h2 className="text-2xl">Lead inbox</h2>
            <p className="mt-2 text-[var(--muted-ink)]">The inbox on this demo stays private until you add a key.</p>
          </Link>
          <Link href="/shops/inventory" className="rounded-3xl border border-[var(--line)] bg-card p-6">
            <h2 className="text-2xl">Shop inventory</h2>
            <p className="mt-2 text-[var(--muted-ink)]">List the parts you carry, with price, install, stock, and a photo you own.</p>
          </Link>
        </div>
        <h2 className="mt-12 text-3xl">Embed</h2>
        <pre className="mt-4 max-w-full min-w-0 whitespace-pre-wrap break-all rounded-2xl border border-[var(--line)] bg-black/50 p-4 text-sm text-[var(--ink)]">{snippet}</pre>
        <p className="mt-3 text-sm text-[var(--muted-ink)]">
          Or load {origin}/embed.js with data-shop=&quot;northline&quot;.
        </p>
      </main>
      <SiteFooter />
    </>
  )
}
