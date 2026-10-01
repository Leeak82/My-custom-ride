import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { BuildDetail } from "@/components/garage/build-detail"
import { SiteFooter, SiteHeader } from "@/components/shell/site-chrome"
import { getActor } from "@/lib/actor"

export const metadata: Metadata = { title: "Build", robots: { index: false } }
export const dynamic = "force-dynamic"

export default async function BuildPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor()
  if (!actor.user) redirect("/login")
  const { id } = await params
  return (
    <>
      <SiteHeader />
      <main id="content" className="mx-auto w-full max-w-3xl flex-1 px-4 py-10">
        <BuildDetail id={id} />
      </main>
      <SiteFooter />
    </>
  )
}
