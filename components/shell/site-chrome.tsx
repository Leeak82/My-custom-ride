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
    <header className="border-b border-[var(--line)] bg-[color-mix(in_oklab,var(--paper)_88%,white)] backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-6 px-4 py-3.5">
        <Link href="/" className="group flex items-center gap-2.5">
          <span className="size-2.5 rounded-full bg-primary shadow-[0_0_0_4px_color-mix(in_oklab,var(--primary)_18%,transparent)]" aria-hidden />
          <span className="font-heading text-[1.7rem] leading-none tracking-[-0.03em] text-[var(--ink)]">CAR-MODz</span>
        </Link>
        <nav className="hidden items-center gap-5 text-sm md:flex" aria-label="Primary">
          {LINKS.filter(([, href]) => href !== "/studio").map(([label, href]) => (
            <Link
              key={href}
              href={href}
              className="text-[var(--muted-ink)] underline-offset-4 transition hover:text-[var(--ink)] hover:underline"
            >
              {label}
            </Link>
          ))}
          <Link
            href="/studio"
            className="rounded-full bg-primary px-4 py-2 text-primary-foreground shadow-[0_10px_24px_-16px_var(--primary)]"
          >
            Open studio
          </Link>
        </nav>
        <Link href="/studio" className="rounded-full bg-primary px-4 py-2 text-sm text-primary-foreground md:hidden">
          Studio
        </Link>
      </div>
      <nav className="flex gap-4 overflow-x-auto px-4 pb-3 text-sm md:hidden" aria-label="Sections">
        {LINKS.filter(([, href]) => href !== "/studio").map(([label, href]) => (
          <Link key={href} href={href} className="shrink-0 text-[var(--muted-ink)]">
            {label}
          </Link>
        ))}
      </nav>
    </header>
  )
}

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-[var(--line)] bg-[color-mix(in_oklab,var(--paper)_70%,white)]">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-[var(--muted-ink)] sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-heading text-xl tracking-[-0.03em] text-[var(--ink)]">CAR-MODz</p>
          <p className="mt-1 max-w-md">Previews parts on your photo. It does not check fitment, and it does not replace the car.</p>
        </div>
        <div className="flex gap-4">
          <Link href="/referrals" className="underline-offset-4 hover:text-[var(--ink)] hover:underline">Referrals</Link>
          <Link href="/privacy" className="underline-offset-4 hover:text-[var(--ink)] hover:underline">Privacy</Link>
          <Link href="/terms" className="underline-offset-4 hover:text-[var(--ink)] hover:underline">Terms</Link>
          <Link href="/shops" className="underline-offset-4 hover:text-[var(--ink)] hover:underline">For shops</Link>
        </div>
      </div>
    </footer>
  )
}
