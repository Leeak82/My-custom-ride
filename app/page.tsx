import Link from "next/link"
import Image from "next/image"
import { SiteFooter, SiteHeader } from "@/components/shell/site-chrome"
import { productsIn } from "@/lib/catalog"

export default function HomePage() {
  const wheels = productsIn("wheels").slice(0, 4)
  return (
    <>
      <SiteHeader />
      <main id="content">
        <section className="mx-auto grid max-w-6xl gap-10 px-4 py-12 lg:grid-cols-[1.1fr_0.9fr] lg:py-20">
          <div>
            <p className="text-sm tracking-[0.18em] uppercase text-[var(--muted-ink)]">Three free renders. No card.</p>
            <h1 className="mt-3 max-w-xl text-5xl leading-[0.95] sm:text-7xl">The part changes. The car does not.</h1>
            <p className="mt-6 max-w-lg text-lg text-[var(--muted-ink)]">
              Upload a photo from your phone. Pick a real wheel, a 3M or Avery color, or a tint percentage.
              Stillframe edits that part and keeps the rest of the photo.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/studio" className="rounded-full bg-[var(--ink)] px-5 py-3 text-[var(--paper)]">
                Try it on your car
              </Link>
              <Link href="/pricing" className="rounded-full border border-[var(--line)] px-5 py-3">
                $4.99 for 25, not $10 a week
              </Link>
            </div>
          </div>
          <figure className="relative">
            <Image
              src="/samples/sedan.jpg"
              alt="Sample photo of a silver car in a driveway, used to try the studio"
              width={1600}
              height={1067}
              priority
              className="aspect-[4/3] w-full rounded-3xl object-cover"
              sizes="(min-width: 1024px) 40vw, 100vw"
            />
            <figcaption className="mt-2 text-sm text-[var(--muted-ink)]">
              A sample exterior. Your render uses the photo you upload.
            </figcaption>
          </figure>
        </section>
        <section className="border-y border-[var(--line)]">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 md:grid-cols-3">
            {[
              ["Only the part you picked", "A mask keeps the background and the rest of the car, then a quality check retries a weak edit."],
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
            <Link href="/wheels" className="text-sm underline">See wheels on your car</Link>
          </div>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {wheels.map((wheel) => (
              <li key={wheel.id} className="rounded-2xl border border-[var(--line)] bg-white/70 p-4">
                <div className="text-xs tracking-wide uppercase text-[var(--muted-ink)]">{wheel.brand}</div>
                <div className="mt-1 text-lg">{wheel.model}</div>
                <p className="mt-2 text-sm text-[var(--muted-ink)]">{wheel.priceNote}</p>
              </li>
            ))}
          </ul>
        </section>
        <section className="bg-[var(--ink)] text-[var(--paper)]">
          <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-12 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-3xl">Run it on your shop site</h2>
              <p className="mt-2 max-w-xl text-white/75">
                A white-label page and an embed for wrap, tint, and wheel shops. Leads land with the preview attached. Shop billing is not turned on yet.
              </p>
            </div>
            <Link href="/shops" className="rounded-full bg-[var(--paper)] px-5 py-3 text-[var(--ink)]">
              Shop foundation
            </Link>
          </div>
        </section>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "SoftwareApplication",
              name: "Stillframe",
              applicationCategory: "DesignApplication",
              offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
              description: "Preview real wheels, wraps, and tint on a photo of your car.",
            }),
          }}
        />
      </main>
      <SiteFooter />
    </>
  )
}
