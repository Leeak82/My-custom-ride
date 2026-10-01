import Link from "next/link"
import { Wordmark } from "@/components/brand/wordmark"

const LINKS = [
  ["Studio", "/studio"],
  ["Wheels", "/wheels"],
  ["Wraps", "/wraps"],
  ["Tint", "/tint"],
  ["Stance", "/stance"],
  ["Interior", "/interior"],
  ["Shops", "/shops"],
  ["Pricing", "/pricing"],
]

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-[var(--line)] bg-[color-mix(in_srgb,var(--paper)_86%,transparent)] backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <Link href="/" className="inline-flex min-h-11 items-center" aria-label="My Custom Ride home">
          <Wordmark size="sm" />
        </Link>
        <nav className="hidden items-center gap-1 text-sm md:flex" aria-label="Primary">
          {LINKS.filter(([, href]) => href !== "/studio").map(([label, href]) => (
            <Link
              key={href}
              href={href}
              className="inline-flex min-h-11 items-center px-2 text-[var(--muted-ink)] underline-offset-4 transition hover:text-[var(--ink)] hover:underline"
            >
              {label}
            </Link>
          ))}
          <Link
            href="/studio"
            className="ml-2 inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-primary-foreground shadow-[0_0_24px_-8px_#c6ff00]"
          >
            Open studio
          </Link>
        </nav>
        <Link href="/studio" className="inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-sm text-primary-foreground md:hidden">
          Studio
        </Link>
      </div>
      <nav className="flex gap-1 overflow-x-auto px-3 pb-2 text-sm md:hidden" aria-label="Sections">
        {LINKS.filter(([, href]) => href !== "/studio").map(([label, href]) => (
          <Link key={href} href={href} className="inline-flex min-h-11 shrink-0 items-center px-2 text-[var(--muted-ink)]">
            {label}
          </Link>
        ))}
      </nav>
    </header>
  )
}

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-[var(--line)]">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-[var(--muted-ink)] sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Wordmark size="sm" />
          <p className="mt-3 max-w-md">Previews parts on your photo. It does not check fitment, and it does not replace the car.</p>
        </div>
        <div className="flex flex-wrap gap-1">
          <Link href="/referrals" className="inline-flex min-h-11 items-center px-2 underline-offset-4 hover:text-[var(--ink)] hover:underline">Referrals</Link>
          <Link href="/privacy" className="inline-flex min-h-11 items-center px-2 underline-offset-4 hover:text-[var(--ink)] hover:underline">Privacy</Link>
          <Link href="/terms" className="inline-flex min-h-11 items-center px-2 underline-offset-4 hover:text-[var(--ink)] hover:underline">Terms</Link>
          <Link href="/shops" className="inline-flex min-h-11 items-center px-2 underline-offset-4 hover:text-[var(--ink)] hover:underline">For shops</Link>
        </div>
      </div>
    </footer>
  )
}
