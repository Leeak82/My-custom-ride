import { notFound } from "next/navigation"
import { Wordmark } from "@/components/brand/wordmark"
import { RemixLauncher } from "@/components/share/remix-launcher"
import { prisma } from "@/lib/db"

export const dynamic = "force-dynamic"

export default async function RemixPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const render = await prisma.render.findUnique({ where: { shareToken: token } })
  if (!render) notFound()

  const rows = await prisma.render.findMany({ where: { uploadId: render.uploadId }, orderBy: { createdAt: "asc" } })
  const byId = new Map(rows.map((row) => [row.id, row]))
  const chain: typeof rows = []
  const seen = new Set<string>()
  let current: (typeof rows)[number] | undefined = render
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    chain.push(current)
    current = current.parentRenderId ? byId.get(current.parentRenderId) : undefined
  }
  chain.reverse()

  let vehicle = null
  const parts = chain.map((row) => {
    let options: Record<string, unknown> = {}
    try {
      const parsed = JSON.parse(row.optionsJson) as Record<string, unknown> & { _vehicle?: unknown }
      if (parsed._vehicle) vehicle = parsed._vehicle
      delete parsed._vehicle
      options = parsed
    } catch {}
    return { productId: row.productId, options }
  })

  const recipe = {
    title: render.title?.trim() || render.carLabel?.trim() || render.label,
    carLabel: render.carLabel,
    vehicle,
    parts,
  }

  return (
    <main className="dark min-h-dvh bg-background text-foreground">
      <div className="mx-auto max-w-xl px-4 py-8">
        <Wordmark size="sm" />
        <div className="mt-8"><RemixLauncher token={token} recipe={recipe} /></div>
      </div>
    </main>
  )
}
