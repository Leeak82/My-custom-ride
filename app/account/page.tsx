import { Suspense } from "react"
import type { Metadata } from "next"
import { AccountPanel } from "@/components/account-panel"
import { SiteFooter, SiteHeader } from "@/components/shell/site-chrome"

export const metadata: Metadata = { title: "Account", robots: { index: false } }

export default function AccountPage() {
  return (
    <>
      <SiteHeader />
      <main id="content" className="mx-auto max-w-6xl px-4 py-12">
        <h1 className="text-5xl">Account</h1>
        <p className="mt-3 max-w-xl text-[var(--muted-ink)]">
          Sign in for five renders with every feature. After that, Driver, Pro, and Business renew on the account, and a top-up covers extra renders.
        </p>
        <div className="mt-8">
          <Suspense fallback={<p>Loading account…</p>}>
            <AccountPanel />
          </Suspense>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
