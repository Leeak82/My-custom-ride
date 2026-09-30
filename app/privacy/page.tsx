import type { Metadata } from "next"
import { SiteFooter, SiteHeader } from "@/components/shell/site-chrome"

export const metadata: Metadata = { title: "Privacy" }

export default function PrivacyPage() {
  return (
    <>
      <SiteHeader />
      <main id="content" className="mx-auto max-w-3xl px-4 py-12">
        <h1 className="text-5xl">Privacy</h1>
        <p className="mt-4 text-sm text-[var(--muted-ink)]">Placeholder for counsel. Not legal advice.</p>
        <div className="mt-6 grid gap-4 text-[var(--muted-ink)]">
          <p>Photos you upload can show a license plate, a face, and a location. Treat them as personal data. Stillframe stores the resized JPEG, the render, and the device id used for the free allowance.</p>
          <p>Quote requests store your name, email or phone, ZIP, car, the parts you picked, and the render id. A shop page tags the lead with that shop.</p>
          <p>Payments go through Stripe. Stillframe stores the Checkout session id and the credit ledger, not your card number.</p>
          <p>Free renders are limited per device cookie and by a light rate limit. Do not upload a photo you do not have the right to use.</p>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
