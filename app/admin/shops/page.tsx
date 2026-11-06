import type { Metadata } from "next"
import Link from "next/link"
import { ShopQueue } from "@/components/admin/shop-queue"
import { SiteFooter, SiteHeader } from "@/components/shell/site-chrome"
import { getActor } from "@/lib/actor"
import { isInsightsAdmin } from "@/lib/analytics"
import { listShopSignups } from "@/lib/shop-quotes"

export const metadata: Metadata = { title: "Shop sign-ups", robots: { index: false } }
export const dynamic = "force-dynamic"

export default async function AdminShopsPage() {
  const actor = await getActor()
  const allowed = isInsightsAdmin(actor.user?.email)
  const shops = allowed ? await listShopSignups() : []
  return (
    <>
      <SiteHeader />
      <main id="content" className="mx-auto max-w-6xl px-4 py-12">
        <h1 className="text-5xl">Shop sign-ups</h1>
        {allowed ? (
          <>
            <p className="mt-3 max-w-2xl text-[var(--muted-ink)]">Approve a shop before it shows up for customers. Rejected shops stay off the list.</p>
            <ShopQueue shops={shops} />
          </>
        ) : (
          <p className="mt-6">
            {actor.user ? "This account is not an admin." : "Sign in with an admin email."} <Link href="/login" className="underline">Sign in</Link>
          </p>
        )}
      </main>
      <SiteFooter />
    </>
  )
}
