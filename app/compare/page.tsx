import { Suspense } from "react"
import type { Metadata } from "next"
import { CompareBoard } from "@/components/compare-board"
import { SiteFooter, SiteHeader } from "@/components/shell/site-chrome"

export const metadata: Metadata = { title: "Compare", robots: { index: false } }

export default function ComparePage() {
  return (
    <>
      <SiteHeader />
      <main id="content" className="mx-auto max-w-6xl px-4 py-12">
        <h1 className="text-5xl">Compare variants</h1>
        <p className="mt-3 text-[var(--muted-ink)]">Two or three looks from this device, side by side.</p>
        <div className="mt-8">
          <Suspense fallback={<p>Loading variants…</p>}>
            <CompareBoard />
          </Suspense>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
