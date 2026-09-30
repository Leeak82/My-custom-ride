import Link from "next/link"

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
    <header className="border-b border-[var(--line)]">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4">
        <Link href="/" className="font-heading text-2xl tracking-tight">Stillframe</Link>
        <nav className="hidden items-center gap-4 text-sm md:flex" aria-label="Primary">
          {LINKS.map(([label, href]) => (
            <Link key={href} href={href} className="text-[var(--muted-ink)] hover:text-[var(--ink)]">
              {label}
            </Link>
          ))}
          <Link href="/studio" className="rounded-full bg-[var(--ink)] px-4 py-2 text-[var(--paper)]">
            Open studio
          </Link>
        </nav>
        <Link href="/studio" className="rounded-full bg-[var(--ink)] px-4 py-2 text-sm text-[var(--paper)] md:hidden">
          Studio
        </Link>
      </div>
    </header>
  )
}

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-[var(--line)]">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 text-sm text-[var(--muted-ink)] sm:flex-row sm:justify-between">
        <p>Stillframe previews parts on your photo. It does not check fitment.</p>
        <div className="flex gap-4">
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <Link href="/shops">For shops</Link>
        </div>
      </div>
    </footer>
  )
}
