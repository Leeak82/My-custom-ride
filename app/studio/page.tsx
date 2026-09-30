import type { Metadata } from "next"
import { StudioApp } from "@/components/studio/studio-app"
import type { CategoryId } from "@/lib/catalog"

export const metadata: Metadata = { title: "Studio", robots: { index: false } }

export default async function StudioPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>
}) {
  const params = await searchParams
  const category = (params.category || "wheels") as CategoryId
  return (
    <main id="content">
      <StudioApp initialCategory={category} />
    </main>
  )
}
