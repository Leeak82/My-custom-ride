import Link from "next/link"
import { Wordmark } from "@/components/brand/wordmark"
import { Reveal } from "@/components/marketing/reveal"
import { SiteFooter, SiteHeader } from "@/components/shell/site-chrome"
import { productsIn } from "@/lib/catalog"

const EXAMPLE_TODOS = [
  "Enkei RPF1, finish Gold, size 18x9.5, on the photo the caption names.",
  "3M 2080-G12 gloss black wrap, on the photo the caption names.",
  "20% VLT tint with 3M Ceramic IR film, on the glass in the photo the caption names.",
  "RAYS Volk Racing TE37, finish Bronze, size 18x9.5, on the photo the caption names.",
  "Coverking black seat covers, on the cabin photo the caption names.",
]

export default function HomePage() {
  const wheels = productsIn("wheels").slice(0, 4)
  return (
    <>
      <SiteHeader />
      <main id="content">
        <section className="mx-auto grid max-w-6xl gap-10 px-4 py-12 lg:grid-cols-[1.1fr_0.9fr] lg:py-20">
          <Reveal>
            <Wordmark size="lg" />
            <p className="sticker mt-6">Five renders after sign-in</p>
            <h1 className="mt-5 max-w-xl text-5xl leading-[0.9] text-[var(--ink)] sm:text-7xl">The part changes. <span className="text-primary">The car does not.</span></h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-[var(--muted-ink)]">
              Upload a photo from your phone. Pick a real wheel, a 3M or Avery color, or a tint percentage.
              My Custom Ride edits that part and keeps the rest of the photo.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/studio" className="inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-primary-foreground shadow-[0_0_28px_-8px_#c6ff00]">
                Try it on your car
              </Link>
              <Link href="/pricing" className="inline-flex min-h-11 items-center rounded-full border border-[var(--line)] bg-card px-5 text-[var(--ink)]">
                Plans from $9.99 a month
              </Link>
            </div>
          </Reveal>
          <aside className="spray relative rounded-[1.7rem] border border-dashed border-[#C6FF00]/50 bg-card p-6">
            <p className="sticker">TODO</p>
            <h2 className="mt-4 text-3xl">No example render on this page</h2>
            <p className="mt-3 text-sm leading-relaxed text-[var(--muted-ink)]">
              A before/after here has to be a live-provider render, and the caption has to name the exact part in that photo. The saved eval run had no image key, so those frames stay off this page.
            </p>
            <ul className="mt-4 grid gap-2 text-sm text-[var(--muted-ink)]">
              {EXAMPLE_TODOS.map((item) => (
                <li key={item} className="rounded-xl border border-[var(--line)] px-3 py-2">TODO: {item}</li>
              ))}
            </ul>
          </aside>
        </section>
        <section className="border-y border-[var(--line)]">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 md:grid-cols-3">
            {[
              ["Only the part you picked", "The mask follows the wheels, glass, or panels in the photo. A leak into the plate, badges, or background is sent back."],
              ["Named products", "Volk TE37, Enkei RPF1, 3M 2080-G12, Avery SW900-190-O, tint at 5/20/35/50/70%."],
              ["Then buy or book", "Affiliate search links, plus a quote form a wrap shop can receive with the preview."],
            ].map(([title, copy]) => (
              <div key={title}>
                <h2 className="text-2xl">{title}</h2>
                <p className="mt-2 text-[var(--muted-ink)]">{copy}</p>
              </div>
            ))}
          </div>
        </section>
        <section className="mx-auto max-w-6xl px-4 py-12">
          <div className="flex items-end justify-between gap-4">
            <h2 className="text-4xl">Wheels people actually ask for</h2>
            <Link href="/wheels" className="inline-flex min-h-11 items-center text-sm underline">See wheels on your car</Link>
          </div>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {wheels.map((wheel) => (
              <li key={wheel.id} className="rounded-2xl border border-[var(--line)] bg-card p-4 shadow-[0_18px_40px_-28px_rgb(198_255_0_/_18%)]">
                <div className="text-xs tracking-wide uppercase text-[var(--muted-ink)]">{wheel.brand}</div>
                <div className="mt-1 text-lg">{wheel.model}</div>
                <p className="mt-2 text-sm text-[var(--muted-ink)]">{wheel.priceNote}</p>
              </li>
            ))}
          </ul>
        </section>
        <section className="border-y border-[var(--line)] bg-card">
          <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-12 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-3xl">Run it on your shop site</h2>
              <p className="mt-2 max-w-xl text-[var(--muted-ink)]">
                A white-label page and an embed for wrap, tint, and wheel shops. Leads land with the preview attached. Shop mode is its own plan, separate from Driver, Pro, and Business.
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
