import { Suspense } from "react"
import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { GarageApp } from "@/components/garage/garage-app"
import { SiteFooter, SiteHeader } from "@/components/shell/site-chrome"
import { getActor } from "@/lib/actor"

export const metadata: Metadata = { title: "My Garage", robots: { index: false } }
export const dynamic = "force-dynamic"

export default async function DashboardPage() {
  const actor = await getActor()
  if (!actor.user) redirect("/login?next=/dashboard")
  return (
    <>
      <SiteHeader />
      <main id="content" className="mx-auto w-full max-w-6xl flex-1 px-4 py-10">
        <h1 className="text-5xl">My Garage</h1>
        <p className="mt-3 max-w-xl text-[var(--muted-ink)]">Vehicles, saved renders, and quote requests on {actor.user.email}.</p>
        <div className="mt-8">
          <Suspense fallback={<p>Loading your garage…</p>}>
            <GarageApp />
          </Suspense>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
