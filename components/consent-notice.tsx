import Link from "next/link"

export function ConsentNotice() {
  return (
    <div data-consent-banner className="shrink-0 border-b border-[var(--line)] bg-card px-4 py-4 text-[var(--ink)]">
      <form method="post" action="/api/consent" className="mx-auto flex max-w-6xl flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <p className="max-w-3xl text-sm">
          Analytics stay off until you allow them. Photos and exact locations stay out. <Link href="/privacy" className="underline">Privacy</Link>
        </p>
        <div className="flex shrink-0 gap-2">
          <button type="submit" name="choice" value="denied" className="h-11 min-h-11 rounded-lg border px-4 text-sm">
            Do not sell or share
          </button>
          <button type="submit" name="choice" value="granted" className="h-11 min-h-11 rounded-lg bg-primary px-4 text-sm text-primary-foreground">
            Allow analytics
          </button>
        </div>
      </form>
    </div>
  )
}
