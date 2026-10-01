import type { Metadata } from "next"
import { SiteFooter, SiteHeader } from "@/components/shell/site-chrome"
import { AFFILIATE_DISCLOSURE } from "@/lib/affiliates"
import { SUPPORT_EMAIL } from "@/lib/brand"

export const metadata: Metadata = { title: "Terms" }

export default function TermsPage() {
  return (
    <>
      <SiteHeader />
      <main id="content" className="mx-auto max-w-3xl px-4 py-12">
        <h1 className="text-5xl">Terms</h1>
        <p className="mt-4 text-sm text-[var(--muted-ink)]">Placeholder for counsel. Not legal advice.</p>
        <div className="mt-6 grid gap-4 text-[var(--muted-ink)]">
          <p>Renders are previews. They are not a fitment check, a paint match, or a promise that a shop can install the part.</p>
          <p>Wheel, film, and tint names are used so you can find the product. My Custom Ride does not claim those brands endorse this preview.</p>
          <p>{AFFILIATE_DISCLOSURE} A buy link is not an endorsement, and the retailer sets the price.</p>
          <p>Driver, Pro, and Business are monthly or annual subscriptions. Annual is ten times the monthly price. A $4.99 top-up adds 25 renders and does not renew. A failed render returns that render to the allowance. Shop mode is a separate plan.</p>
          <p>Demo mode without an image API key is a simulated preview and is labeled as such.</p>
          <p>
            Questions about these terms go to{" "}
            <a className="underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
