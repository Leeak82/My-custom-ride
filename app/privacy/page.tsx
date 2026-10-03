import type { Metadata } from "next"
import { ConsentChoice } from "@/components/consent-banner"
import { SiteFooter, SiteHeader } from "@/components/shell/site-chrome"
import { SUPPORT_EMAIL } from "@/lib/brand"

export const metadata: Metadata = { title: "Privacy" }

export default function PrivacyPage() {
  return (
    <>
      <SiteHeader />
      <main id="content" className="mx-auto max-w-3xl px-4 py-12">
        <h1 className="text-5xl">Privacy</h1>
        <p className="mt-4 text-sm text-[var(--muted-ink)]">Placeholder for counsel. Not legal advice.</p>
        <div className="mt-6 grid gap-4 text-[var(--muted-ink)]">
          <p>Photos you upload can show a license plate, a face, and a location. Treat them as personal data. My Custom Ride stores the resized JPEG, the render, and the device id.</p>
          <p>Quote requests store your name, email or phone, ZIP, car, the parts you picked, and the render id. A shop page tags the lead with that shop.</p>
          <p>Payments go through Stripe. My Custom Ride stores the customer, the subscription, and how many renders were used in the period, not your card number. Cancel and upgrade go through the Stripe Customer Portal.</p>
          <p>One render is free without sign-in. Sign in to save it and get three more free renders, then choose a paid plan. Shared links add “Made with My Custom Ride” when someone else opens them. Do not upload a photo you do not have the right to use.</p>
          <h2 className="pt-4 text-2xl text-[var(--ink)]">Product analytics</h2>
          <p>
            If you allow analytics, My Custom Ride stores aggregated product events for 90 days and can forward the same events to PostHog. The PostHog key is optional. With no key, nothing is sent there. We do not sell personal data, and the admin view shows counts only.
          </p>
          <p>What can be collected after you allow it:</p>
          <ul className="list-disc pl-5">
            <li>Sign-up method (magic link or Google), not your email address.</li>
            <li>Vehicle make, model, year, and type: car, truck, or motorcycle.</li>
            <li>Whether a photo was classified as an exterior or an interior. The photo itself is not sent.</li>
            <li>Mod category and the catalog part you pick.</li>
            <li>Render started, completed, or failed, and which variant you keep.</li>
            <li>Before/after share or download, buy-link clicks (part and retailer), and fitment result.</li>
            <li>Shop quote category and city, when a city is known. ZIP codes, street addresses, names, emails, and phone numbers are not analytics fields.</li>
            <li>Assistant topic from a fixed list, not the chat text.</li>
            <li>Referral sent or redeemed, paywall viewed, plan purchased, and churn.</li>
          </ul>
          <p>
            Legal basis for this analytics is consent (GDPR). You can refuse or withdraw it. The “Do not sell or share” choice is the CCPA opt-out: it stops new analytics on this browser, including any share with PostHog. Earlier aggregates are counts, not a profile we sell.
          </p>
          <ConsentChoice />
          <p>
            Questions about this page go to{" "}
            <a className="underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}

