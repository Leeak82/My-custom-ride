import Link from "next/link"
import type { Metadata } from "next"
import { SiteFooter, SiteHeader } from "@/components/shell/site-chrome"
import { productsIn, type CategoryId } from "@/lib/catalog"

const PAGES: Record<string, { title: string; category: CategoryId; lede: string }> = {
  wheels: {
    title: "See wheels on your car",
    category: "wheels",
    lede: "TE37, RPF1, HF-5, Turbomac, and the rest of the short list, on the photo you took.",
  },
  wraps: {
    title: "See a vinyl wrap on your car",
    category: "wrap",
    lede: "3M 2080 and Avery SW900 colors, named the way a shop orders the film.",
  },
  tint: {
    title: "See window tint on your car",
    category: "tint",
    lede: "5, 20, 35, 50, and 70 percent VLT. Laws depend on the window and the state.",
  },
  stance: {
    title: "See a lift or drop on your car",
    category: "stance",
    lede: "Height presets tied to real springs and leveling kits, from a 1 inch drop to a 3.5 inch lift.",
  },
  interior: {
    title: "Preview interior parts",
    category: "interior",
    lede: "Early preview. Seat covers, a steering wheel, or ambient light, from a cabin photo.",
  },
}

export function landingMetadata(slug: keyof typeof PAGES): Metadata {
  const page = PAGES[slug]
  return { title: page.title, description: page.lede }
}

export function ModLanding({ slug }: { slug: keyof typeof PAGES }) {
  const page = PAGES[slug]
  const products = productsIn(page.category).slice(0, 6)
  return (
    <>
      <SiteHeader />
      <main id="content" className="mx-auto max-w-6xl px-4 py-12">
        <p className="text-sm tracking-[0.16em] uppercase text-[var(--muted-ink)]">On your photo</p>
        <h1 className="mt-2 max-w-3xl text-5xl leading-none">{page.title}</h1>
        <p className="mt-4 max-w-2xl text-lg text-[var(--muted-ink)]">{page.lede}</p>
        <Link href={`/studio?category=${page.category}`} className="mt-8 inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-primary-foreground">
          Open the studio
        </Link>
        <ul className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((product) => (
            <li key={product.id} className="rounded-2xl border border-[var(--line)] bg-card p-4">
              <div className="text-xs uppercase tracking-wide text-[var(--muted-ink)]">{product.brand}</div>
              <div className="mt-1 text-lg">{product.code ? `${product.code} ${product.model}` : product.model}</div>
              <p className="mt-2 text-sm text-[var(--muted-ink)]">{product.about}</p>
            </li>
          ))}
        </ul>
      </main>
      <SiteFooter />
    </>
  )
}
