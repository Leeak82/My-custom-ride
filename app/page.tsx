import Link from "next/link"
import { Wordmark } from "@/components/brand/wordmark"
import { Reveal } from "@/components/marketing/reveal"
import { SiteFooter, SiteHeader } from "@/components/shell/site-chrome"
import { BeforeAfter } from "@/components/studio/before-after"
import { BRAND_TAGLINE } from "@/lib/brand"
import { FREE_THEN_SIGN_IN } from "@/lib/guest-copy"
import { HomeRenderStatusBanner } from "@/components/render-status-banner"

export default function HomePage() {
  return (
    <>
      <SiteHeader />
      <HomeRenderStatusBanner />
      <main id="content">
        <section className="mx-auto grid max-w-6xl gap-10 px-4 py-12 lg:grid-cols-[1.1fr_0.9fr] lg:py-20">
          <Reveal>
            <Wordmark size="lg" />
            <p className="sticker mt-6">{FREE_THEN_SIGN_IN}</p>
            <h1 className="mt-5 max-w-xl text-5xl leading-[0.9] text-[var(--ink)] sm:text-7xl">{BRAND_TAGLINE}</h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-[var(--muted-ink)]">
              Add a photo, confirm the vehicle, pick every mod you want, then render and get the parts.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/studio" className="inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-primary-foreground shadow-[0_0_28px_-8px_#c6ff00]">
                Start with your photo
              </Link>
              <Link href="/pricing" className="inline-flex min-h-11 items-center rounded-full border border-[var(--line)] bg-card px-5 text-[var(--ink)]">
                Plans from $9.99 a month
              </Link>
            </div>
          </Reveal>
          <aside className="grid gap-4">
            <div className="overflow-hidden rounded-[1.7rem] border border-[var(--line)] bg-card p-3 sm:p-4">
              <BeforeAfter before="/samples/motorcycle-mt07.jpg" after="/samples/motorcycle-mt07-after.jpg" />
              <p className="mt-3 px-1 text-xs leading-relaxed text-[var(--muted-ink)]">
                Yamaha MT-07 by Trougnouf, CC BY 4.0, via Wikimedia Commons. After: black wheels and a lower ride height. AI preview.
              </p>
            </div>
            <div className="overflow-hidden rounded-[1.7rem] border border-[var(--line)] bg-card p-3 sm:p-4">
              {/* TODO: replace this placeholder with a licensed exterior car before/after pair already in the repo. Do not generate or download an image. */}
              <div
                role="img"
                aria-label="Car before and after placeholder"
                className="grid aspect-[4/3] place-items-center rounded-[1.4rem] border border-dashed border-[var(--line)] bg-neutral-800/40 px-6 text-center"
              >
                <div>
                  <p className="text-sm font-medium text-[var(--ink)]">Car before / after</p>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--muted-ink)]">Placeholder. No licensed exterior car photo is in this repo yet.</p>
                </div>
              </div>
              <p className="mt-3 px-1 text-xs leading-relaxed text-[var(--muted-ink)]">
                TODO: licensed car before/after. The motorcycle example above stays.
              </p>
            </div>
          </aside>
        </section>
        <section className="border-t border-[var(--line)]">
          <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-12 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-3xl">Trending builds</h2>
              <p className="mt-2 max-w-xl text-[var(--muted-ink)]">
                Renders from riders who chose to share them. Everything else stays private.
              </p>
            </div>
            <Link href="/trending" className="inline-flex min-h-11 items-center rounded-full border border-[var(--line)] bg-card px-5 text-[var(--ink)]">
              See trending builds
            </Link>
          </div>
        </section>
        <section className="border-t border-[var(--line)] bg-card">
          <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-12 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-3xl">Get more customers for your shop.</h2>
              <p className="mt-2 max-w-xl text-[var(--muted-ink)]">
                Show customers your work on their own car and get quote requests with the preview attached.
              </p>
            </div>
            <Link href="/shops" className="inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-primary-foreground">
              For shops
            </Link>
          </div>
        </section>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "SoftwareApplication",
              name: "My Custom Ride",
              applicationCategory: "DesignApplication",
              offers: [
                { "@type": "Offer", name: "Driver", price: "9.99", priceCurrency: "USD" },
                { "@type": "Offer", name: "Pro", price: "19.99", priceCurrency: "USD" },
                { "@type": "Offer", name: "Business", price: "49.00", priceCurrency: "USD" },
              ],
              description: "Preview wheels, wraps, paint, decals, and fleet logos on a photo of your vehicle.",
            }),
          }}
        />
      </main>
      <SiteFooter />
    </>
  )
}

