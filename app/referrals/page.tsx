import type { Metadata } from "next"
import { ReferralsPanel } from "@/components/referrals-panel"
import { SiteFooter, SiteHeader } from "@/components/shell/site-chrome"

export const metadata: Metadata = { title: "Referrals", robots: { index: false } }

export default function ReferralsPage() {
  return (
    <>
      <SiteHeader />
      <main id="content" className="mx-auto max-w-6xl px-4 py-12">
        <h1 className="text-5xl">Referrals</h1>
        <p className="mt-3 max-w-xl text-[var(--muted-ink)]">
          Share your link. When a friend signs up, verifies a phone, and finishes their first render, you each get 5 bonus renders on top of their free 5. One reward per phone and device. Ten rewarded invites a month. A shop earns one free month of Business when a customer it refers becomes a paying subscriber.
        </p>
        <div className="mt-8">
          <ReferralsPanel />
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
