import type { Metadata } from "next"
import { StudioApp } from "@/components/studio/studio-app"
import type { CategoryId } from "@/lib/catalog"

export const metadata: Metadata = { title: "Studio", robots: { index: false } }

export default async function StudioPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; remix?: string }>
}) {
  const { category, remix } = await searchParams
  return (
    <main id="content" className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <StudioApp initialCategory={category as CategoryId | undefined} remixId={remix} />
    </main>
  )
}
