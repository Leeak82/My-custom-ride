import { notFound } from "next/navigation"
import { StudioApp } from "@/components/studio/studio-app"
import { getShop } from "@/lib/bootstrap"

export const dynamic = "force-dynamic"

export default async function EmbedPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const shop = await getShop(slug)
  if (!shop) notFound()
  return (
    <main id="content" className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <StudioApp
        embed
        shop={{
        slug: shop.slug,
        name: shop.name,
        accent: shop.accent,
        tagline: shop.tagline,
        categories: shop.categories.split(","),
      }}
    />
    </main>
  )
}
