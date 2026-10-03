import type { Metadata } from "next"
import Link from "next/link"
import { RateQueue } from "@/components/admin/rate-queue"
import { SiteFooter, SiteHeader } from "@/components/shell/site-chrome"
import { getActor } from "@/lib/actor"
import { isInsightsAdmin } from "@/lib/analytics"
import { FACEBOOK_PAGE_URL } from "@/lib/brand"
import { prisma } from "@/lib/db"

export const metadata: Metadata = { title: "Rate My Ride queue", robots: { index: false } }
export const dynamic = "force-dynamic"

export default async function RateMyRideQueuePage() {
  const actor = await getActor()
  const allowed = isInsightsAdmin(actor.user?.email)
  const rows = allowed
    ? await prisma.rateMyRideSubmission.findMany({
        orderBy: { createdAt: "desc" },
        take: 50,
        include: { render: { select: { label: true, carLabel: true, optionLabel: true } } },
      })
    : []
  return (
    <>
      <SiteHeader />
      <main id="content" className="mx-auto max-w-6xl px-4 py-12">
        <h1 className="text-5xl">Rate My Ride queue</h1>
        <p className="mt-3 max-w-2xl text-[var(--muted-ink)]">
          Copy the caption, download the 1200×630 card, and post it on the{" "}
          <a href={FACEBOOK_PAGE_URL} className="underline" target="_blank" rel="noreferrer">Facebook page</a>.
          Then mark it posted.
        </p>
        {allowed ? (
          <RateQueue
            rows={rows.map((row) => ({
              id: row.id,
              caption: row.caption,
              status: row.status,
              shareToken: row.shareToken,
              createdAt: row.createdAt.toISOString().slice(0, 16).replace("T", " "),
              label: row.render.optionLabel ? `${row.render.label} · ${row.render.optionLabel}` : row.render.label,
              car: row.render.carLabel || "",
            }))}
          />
        ) : (
          <div className="mt-8 max-w-xl rounded-2xl border bg-card p-5">
            {actor.user ? (
              <p>This account is not an admin. The queue stays on the support account.</p>
            ) : (
              <p>
                Sign in with an admin email to open the queue. <Link href="/login" className="underline">Sign in</Link>
              </p>
            )}
          </div>
        )}
      </main>
      <SiteFooter />
    </>
  )
}
