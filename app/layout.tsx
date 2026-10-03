import type { Metadata, Viewport } from "next"
import type { ReactNode } from "react"
import Script from "next/script"
import { ConsentNotice } from "@/components/consent-notice"
import { Providers } from "@/components/providers"
import { BRAND_NAME, BRAND_TAGLINE } from "@/lib/brand"
import { FREE_THEN_SIGN_IN } from "@/lib/guest-copy"
import { appUrl } from "@/lib/config"
import "./globals.css"

export const metadata: Metadata = {
  metadataBase: new URL(appUrl()),
  title: {
    default: `${BRAND_NAME} — real parts on your car`,
    template: `%s · ${BRAND_NAME}`,
  },
  description:
    `${BRAND_TAGLINE} Add a photo, confirm the vehicle, and preview the mods you pick. ${FREE_THEN_SIGN_IN}.`,
  applicationName: BRAND_NAME,
  openGraph: {
    title: `${BRAND_NAME} — real parts on your car`,
    description: BRAND_TAGLINE,
    siteName: BRAND_NAME,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: `${BRAND_NAME} — real parts on your car`,
    description: BRAND_TAGLINE,
  },
  appleWebApp: {
    capable: true,
    title: BRAND_NAME,
    statusBarStyle: "black-translucent",
  },
}

export const viewport: Viewport = {
  themeColor: "#0c0d0f",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <body className="flex h-dvh flex-col overflow-hidden bg-[var(--paper)] text-[var(--ink)]">
        <link rel="preload" href="/fonts/anton-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <Script id="consent-flag" strategy="beforeInteractive">
          {`try{if(/(?:^|; )sf_analytics=(granted|denied)/.test(document.cookie))document.documentElement.dataset.consent="set"}catch(e){}`}
        </Script>
        <ConsentNotice />
        <a
          href="#content"
          className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:inline-flex focus:min-h-11 focus:items-center focus:bg-primary focus:px-3 focus:text-primary-foreground"
        >
          Skip to content
        </a>
        <Providers>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>
        </Providers>
      </body>
    </html>
  )
}

