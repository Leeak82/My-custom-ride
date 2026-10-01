import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { InventoryApp } from "@/components/shops/inventory-app"
import { SiteFooter, SiteHeader } from "@/components/shell/site-chrome"
import { getActor } from "@/lib/actor"

export const metadata: Metadata = { title: "Shop inventory", robots: { index: false } }
export const dynamic = "force-dynamic"

export default async function ShopInventoryPage() {
  const actor = await getActor()
  if (!actor.user) redirect("/login?next=/shops/inventory")
  return (
    <>
      <SiteHeader />
      <main id="content" className="mx-auto min-w-0 max-w-3xl px-4 py-12">
        <h1 className="text-5xl leading-none">Shop inventory</h1>
        <p className="mt-4 max-w-2xl text-[var(--muted-ink)]">
          Add the parts and services you carry. When a customer picks your shop or enters your ZIP, matching catalog parts show as available, and your own parts appear in each category.
        </p>
        <InventoryApp email={actor.user.email} />
      </main>
      <SiteFooter />
    </>
  )
}
