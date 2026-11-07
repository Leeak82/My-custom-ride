import Link from "next/link"
import { Wordmark } from "@/components/brand/wordmark"
import { AccountMenu, MobileMenuSignOut } from "@/components/shell/account-menu"
import { FACEBOOK_PAGE_URL, SUPPORT_EMAIL } from "@/lib/brand"

const LINKS = [
  ["Studio", "/studio"],
  ["Wheels", "/wheels"],
  ["Wraps", "/wraps"],
  ["Tint", "/tint"],
  ["Stance", "/stance"],
  ["Interior", "/interior"],
  ["Shops", "/shops"],
  ["Trending", "/trending"],
  ["Pricing", "/pricing"],
]

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-[var(--line)] bg-[color-mix(in_srgb,var(--paper)_86%,transparent)] backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center gap-2 px-3 py-2">
        <Link href="/" className="inline-flex min-h-11 w-20 items-center overflow-hidden md:w-auto" aria-label="My Custom Ride home">
          <Wordmark size="sm" />
        </Link>
        <div className="ml-auto flex items-center gap-1 md:hidden">
          <Link href="/studio" className="inline-flex min-h-11 items-center px-2 text-sm text-[var(--ink)]">Studio</Link>
          <AccountMenu />
        </div>
        <nav className="ml-auto hidden items-center gap-1 text-sm md:flex" aria-label="Primary">
          {LINKS.filter(([, href]) => href !== "/studio").map(([label, href]) => (
            <Link
              key={href}
              href={href}
              className="inline-flex min-h-11 items-center px-2 text-[var(--muted-ink)] underline-offset-4 transition hover:text-[var(--ink)] hover:underline"
            >
              {label}
            </Link>
          ))}
          <a href={FACEBOOK_PAGE_URL} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center px-2 text-[var(--muted-ink)] hover:underline">Facebook ↗</a>
          <AccountMenu />
          <Link
            href="/studio"
            className="ml-2 inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-primary-foreground shadow-[0_0_24px_-8px_#c6ff00]"
          >
            Open studio
          </Link>
        </nav>
        <details className="relative md:hidden">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center rounded-full border border-[var(--line)] px-4 text-sm text-[var(--ink)] [&::-webkit-details-marker]:hidden">
            Menu
          </summary>
          <nav className="absolute right-0 z-50 mt-2 grid min-w-52 rounded-2xl border border-[var(--line)] bg-card p-2 shadow-lg" aria-label="Sections">
            {LINKS.map(([label, href]) => (
              <Link key={href} href={href} className="inline-flex min-h-11 items-center rounded-lg px-3 text-[var(--ink)]">
                {label}
              </Link>
            ))}
            <a href={FACEBOOK_PAGE_URL} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-lg px-3 text-[var(--ink)]">Facebook ↗</a>
            <Link href="/referrals" className="inline-flex min-h-11 items-center rounded-lg px-3 text-[var(--ink)]">Referrals</Link>
            <Link href="/dashboard" className="inline-flex min-h-11 items-center rounded-lg px-3 text-[var(--ink)]">My Garage</Link>
            <MobileMenuSignOut />
          </nav>
        </details>
      </div>
    </header>
  )
}

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-[var(--line)]">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-[var(--muted-ink)] sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Wordmark size="sm" />
          <p className="mt-3 max-w-md">Previews are AI renders. Always confirm fitment with your shop.</p>
          <a href={FACEBOOK_PAGE_URL} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex min-h-11 items-center rounded-full border border-[var(--line)] px-4 text-[var(--ink)] hover:underline">Follow My Custom Ride on Facebook ↗</a>
          <p className="mt-2">
            <a className="underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
          </p>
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

