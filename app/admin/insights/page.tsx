import type { Metadata } from "next"
import Link from "next/link"
import { getActor } from "@/lib/actor"
import { insightsReport, isInsightsAdmin, posthogConfigured } from "@/lib/analytics"
import type { InsightsReport } from "@/lib/analytics"
import { SiteFooter, SiteHeader } from "@/components/shell/site-chrome"

export const metadata: Metadata = { title: "Insights", robots: { index: false } }

export const dynamic = "force-dynamic"

export default async function InsightsPage() {
  const actor = await getActor()
  const allowed = isInsightsAdmin(actor.user?.email)
  return (
    <>
      <SiteHeader />
      <main id="content" className="mx-auto max-w-6xl px-4 py-12">
        <h1 className="text-5xl">Insights</h1>
        {allowed ? (
          <p className="mt-3 flex gap-4">
            <Link href="/admin/rate-my-ride" className="underline">Rate My Ride queue</Link>
            <Link href="/admin/shops" className="underline">Shop sign-ups</Link>
          </p>
        ) : null}
        <p className="mt-3 max-w-2xl text-[var(--muted-ink)]">
          Aggregated product counts from browsers that allowed analytics. No photos, no exact locations, and no personal data for sale.
        </p>
        {allowed ? <Dashboard report={await insightsReport()} posthog={posthogConfigured()} /> : <Locked signedIn={Boolean(actor.user)} />}
      </main>
      <SiteFooter />
    </>
  )
}

function Locked({ signedIn }: { signedIn: boolean }) {
  return (
    <div className="mt-8 max-w-xl rounded-2xl border bg-card p-5">
      {signedIn ? (
        <p>This account is not an insights admin. Insights stay on the support account.</p>
      ) : (
        <p>
          Sign in with an admin email to open insights. <Link href="/login" className="underline">Sign in</Link>
        </p>
      )}
    </div>
  )
}

function Dashboard({ report, posthog }: { report: InsightsReport; posthog: boolean }) {
  const maxFunnel = Math.max(1, ...report.funnel.map((step) => step.events))
  const empty = report.funnel.every((step) => step.events === 0) && report.topParts.length === 0
  return (
    <div className="mt-8 grid gap-8">
      <p className="text-sm text-[var(--muted-ink)]">
        Last {report.windowDays} days. PostHog is {posthog ? "configured" : "not configured, so events stay on this server"}.
      </p>
      {empty ? <p>No opted-in events in this window yet.</p> : null}
      <section className="rounded-2xl border bg-card p-4">
        <h2 className="text-2xl">Today&apos;s spend</h2>
        <p className="mt-3 font-heading text-4xl">${report.spend.spendUsd.toFixed(2)}</p>
        <p className="mt-2 text-sm text-[var(--muted-ink)]">Alarm at ${report.spend.alarmUsd.toFixed(2)} for model spend since midnight UTC.</p>
        {report.spend.alarmed ? (
          <p className="mt-3 text-sm" role="alert">Daily spend alarm. Today&apos;s model spend reached the limit.</p>
        ) : (
          <p className="mt-3 text-sm">Under the daily spend alarm.</p>
        )}
        <p className="mt-3 text-sm">
          Guest renders today: {report.spend.guestRenders} of {report.spend.guestBudget}.
          {report.spend.guestAlarm ? " The guest budget is full." : ""}
        </p>
      </section>
      <section>
        <h2 className="text-2xl">Upload to quote</h2>
        <ol className="mt-4 grid gap-3">
          {report.funnel.map((step) => (
            <li key={step.step} className="grid gap-1">
              <div className="flex justify-between text-sm">
                <span>{step.step}</span>
                <span>{step.events} events · {step.people} browsers</span>
              </div>
              <div className="h-2 rounded-full bg-[var(--line)]">
                <div className="h-2 rounded-full bg-primary" style={{ width: step.events ? `${Math.max(4, (step.events / maxFunnel) * 100)}%` : "0%" }} />
              </div>
            </li>
          ))}
        </ol>
      </section>
      <section className="grid gap-4 md:grid-cols-3">
        <Rank title="Top categories" rows={report.topCategories} />
        <Rank title="Top parts" rows={report.topParts} />
        <Rank title="Top vehicles" rows={report.topVehicles} />
      </section>
      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border bg-card p-4">
          <h2 className="text-2xl">Free to paid</h2>
          <p className="mt-3 text-sm text-[var(--muted-ink)]">{report.conversion.signedUp} sign-ups · {report.conversion.purchased} plan purchases</p>
          <p className="mt-1 font-heading text-4xl">
            {report.conversion.rate == null ? "—" : `${Math.round(report.conversion.rate * 100)}%`}
          </p>
          <p className="mt-3 text-sm text-[var(--muted-ink)]">
            {report.totals.rendersCompleted} renders completed, {report.totals.rendersFailed} failed, {report.totals.churn} churn events.
          </p>
        </div>
        <div className="rounded-2xl border bg-card p-4">
          <h2 className="text-2xl">Buy clicks by retailer</h2>
          {report.retailers.length ? (
            <ul className="mt-3 grid gap-2 text-sm">
              {report.retailers.map((row) => (
                <li key={row.name} className="flex justify-between border-b border-[var(--line)] py-1">
                  <span>{row.name}</span>
                  <span>{row.events}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-[var(--muted-ink)]">No buy clicks yet.</p>
          )}
        </div>
      </section>
      <section>
        <h2 className="text-2xl">Trending mods by week</h2>
        {report.weeks.length ? (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[28rem] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--line)] text-[var(--muted-ink)]">
                  <th className="py-2 font-medium">Week</th>
                  <th className="py-2 font-medium">Category</th>
                  <th className="py-2 font-medium">Picks</th>
                </tr>
              </thead>
              <tbody>
                {report.weeks.map((row) => (
                  <tr key={`${row.week}-${row.category}`} className="border-b border-[var(--line)]">
                    <td className="py-2">{row.week}</td>
                    <td className="py-2">{row.category}</td>
                    <td className="py-2">{row.events}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-3 text-sm text-[var(--muted-ink)]">No part picks in this window.</p>
        )}
      </section>
    </div>
  )
}

function Rank({ title, rows }: { title: string; rows: Array<{ name: string; events: number }> }) {
  return (
    <div className="rounded-2xl border bg-card p-4">
      <h2 className="text-2xl">{title}</h2>
      {rows.length ? (
        <ul className="mt-3 grid gap-2 text-sm">
          {rows.map((row) => (
            <li key={row.name} className="flex justify-between gap-3 border-b border-[var(--line)] py-1">
              <span className="truncate">{row.name}</span>
              <span>{row.events}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-[var(--muted-ink)]">Nothing yet.</p>
      )}
    </div>
  )
}
