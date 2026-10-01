import type { Metadata } from "next"
import { StudioApp } from "@/components/studio/studio-app"

export const metadata: Metadata = { title: "Studio", robots: { index: false } }

export default function StudioPage() {
  return (
    <main id="content">
      <StudioApp />
    </main>
  )
}
