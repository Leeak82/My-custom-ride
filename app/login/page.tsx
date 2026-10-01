import { Suspense } from "react"
import type { Metadata } from "next"
import { LoginPanel } from "@/components/auth/login-panel"
import { Wordmark } from "@/components/brand/wordmark"
import { SiteFooter, SiteHeader } from "@/components/shell/site-chrome"

export const metadata: Metadata = { title: "Sign in", robots: { index: false } }

export default function LoginPage() {
  return (
    <>
      <SiteHeader />
      <main id="content" className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-12">
        <Wordmark size="lg" />
        <h1 className="mt-6 max-w-xl text-5xl leading-[0.9]">Sign in</h1>
        <p className="mt-4 max-w-md text-[var(--muted-ink)]">
          Your garage keeps the vehicles, renders, and quote requests on this account.
        </p>
        <div className="mt-8">
          <Suspense fallback={<p className="text-[var(--muted-ink)]">Loading sign-in…</p>}>
            <LoginPanel />
          </Suspense>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
