import Link from "next/link"
import type { Metadata } from "next"
import { SiteFooter, SiteHeader } from "@/components/shell/site-chrome"
import { PartOptionRow } from "@/components/studio/part-card"
import { productsIn, type CategoryId } from "@/lib/catalog"

const PAGES: Record<string, { title: string; category: CategoryId; lede: string }> = {
  wheels: {
    title: "See wheels on your car",
    category: "wheels",
    lede: "Named wheels on your photo.",
  },
  wraps: {
    title: "See a vinyl wrap on your car",
    category: "wrap",
    lede: "3M and Avery film colors.",
  },
  tint: {
    title: "See window tint on your car",
    category: "tint",
    lede: "5 to 70 percent VLT.",
  },
  stance: {
    title: "See a lift or drop on your car",
    category: "stance",
    lede: "Drops and lifts, on your photo.",
  },
  interior: {
    title: "Preview interior parts",
    category: "interior",
    lede: "Seat covers, wheels, and ambient light.",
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
            <li key={product.id}>
              <PartOptionRow item={product} />
            </li>
          ))}
        </ul>
      </main>
      <SiteFooter />
    </>
  )
}
