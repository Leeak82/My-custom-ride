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
          <p>Photos you upload can show a license plate, a face, and a location. Treat them as personal data. CAR-MODz stores the resized JPEG, the render, and the device id.</p>
          <p>Quote requests store your name, email or phone, ZIP, car, the parts you picked, and the render id. A shop page tags the lead with that shop.</p>
          <p>Payments go through Stripe. CAR-MODz stores the customer, the subscription, and how many renders were used in the period, not your card number. Cancel and upgrade go through the Stripe Customer Portal.</p>
          <p>Sign-in is required to render. The first five renders are on the account. Shared links add the CAR-MODz mark when someone else opens them. Do not upload a photo you do not have the right to use.</p>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
