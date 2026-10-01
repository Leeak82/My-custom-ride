import type { Metadata } from "next"
import type { ReactNode } from "react"
import { Fraunces, Geist } from "next/font/google"
import { Providers } from "@/components/providers"
import "./globals.css"

const geist = Geist({ subsets: ["latin"], variable: "--font-geist-sans" })
const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-fraunces" })

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL || "http://127.0.0.1:43123"),
  title: {
    default: "CAR-MODz — real parts on your car",
    template: "%s · CAR-MODz",
  },
  description:
    "Upload a photo of your car and preview real wheels, wraps, paint, decals, and fleet logos. Five renders after sign-in.",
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
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${geist.variable} ${fraunces.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full flex flex-col bg-[var(--paper)] text-[var(--ink)]">
        <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-3">
          Skip to content
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
