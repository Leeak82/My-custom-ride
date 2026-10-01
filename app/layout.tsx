import type { Metadata, Viewport } from "next"
import type { ReactNode } from "react"
import Script from "next/script"
import { ConsentNotice } from "@/components/consent-notice"
import { Providers } from "@/components/providers"
import "./globals.css"

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL || "http://127.0.0.1:43123"),
  title: {
    default: "CAR-MODz — real parts on your car",
    template: "%s · CAR-MODz",
  },
  description:
    "Upload a photo of your car and preview real wheels, wraps, paint, decals, and fleet logos. Five renders after sign-in.",
  applicationName: "CAR-MODz",
  openGraph: {
    title: "CAR-MODz — real parts on your car",
    description: "The part changes. The photo stays yours.",
    siteName: "CAR-MODz",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "CAR-MODz — real parts on your car",
    description: "The part changes. The photo stays yours.",
  },
  appleWebApp: {
    capable: true,
    title: "CAR-MODz",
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
      <body className="min-h-full flex flex-col bg-[var(--paper)] text-[var(--ink)]">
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
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
