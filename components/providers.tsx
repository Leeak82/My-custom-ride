"use client"

import { ThemeProvider } from "next-themes"
import { ConsentBanner } from "@/components/consent-banner"
import { Toaster } from "@/components/ui/sonner"

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
      {children}
      <ConsentBanner />
      <Toaster />
    </ThemeProvider>
  )
}
