import type { Metadata } from "next"
import Link from "next/link"
import { SiteFooter, SiteHeader } from "@/components/shell/site-chrome"
import { listTrending } from "@/lib/trending"

export const metadata: Metadata = { title: "Trending builds" }
export const dynamic = "force-dynamic"

export default async function TrendingPage() {
  const builds = await listTrending()
  return (
    <>
      <SiteHeader />
      <main id="content" className="mx-auto max-w-6xl px-4 py-12">
        <h1 className="text-5xl">Trending builds</h1>
        <p className="mt-3 max-w-2xl text-[var(--muted-ink)]">
          Recent renders riders chose to share. A build stays private until that rider opts in.
        </p>
        {builds.length ? (
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {builds.map((build) => (
              <li key={build.id} className="overflow-hidden rounded-2xl border bg-card">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={build.imageUrl} alt="" className="aspect-[4/3] w-full bg-black object-contain" />
                <div className="grid gap-1 p-3">
                  <p className="font-medium">{build.title}</p>
                  {build.handle ? <p className="text-sm text-[var(--muted-ink)]">{build.handle}</p> : null}
                  <p className="text-xs uppercase tracking-wide text-[var(--muted-ink)]">{build.category}</p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-8">No shared builds yet.</p>
        )}
        <p className="mt-8">
          <Link href="/studio" className="underline">Open the studio</Link>
        </p>
      </main>
      <SiteFooter />
    </>
  )
}
