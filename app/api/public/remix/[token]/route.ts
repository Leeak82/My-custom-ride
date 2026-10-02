import { NextResponse } from "next/server"
import { prisma } from "@/lib/db"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params
  const leaf = await prisma.render.findUnique({ where: { shareToken: token } })
  if (!leaf) {
    return NextResponse.json({ error: { message: "That shared build is no longer available." } }, { status: 404 })
  }

  const rows = await prisma.render.findMany({ where: { uploadId: leaf.uploadId }, orderBy: { createdAt: "asc" } })
  const byId = new Map(rows.map((row) => [row.id, row]))
  const chain: typeof rows = []
  const seen = new Set<string>()
  let current: (typeof rows)[number] | undefined = leaf
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    chain.push(current)
    current = current.parentRenderId ? byId.get(current.parentRenderId) : undefined
  }
  chain.reverse()

  const parts = chain.map((row) => {
    let options: Record<string, unknown> = {}
    try {
      const parsed = JSON.parse(row.optionsJson) as Record<string, unknown>
      delete parsed._vehicle
      options = parsed
    } catch {}
    return { productId: row.productId, options }
  })

  let vehicle: unknown = null
  for (const row of [...chain].reverse()) {
    try {
      const parsed = JSON.parse(row.optionsJson) as { _vehicle?: unknown }
      if (parsed._vehicle) {
        vehicle = parsed._vehicle
        break
      }
    } catch {}
  }

  return NextResponse.json({
    remix: {
      title: leaf.title?.trim() || leaf.carLabel?.trim() || leaf.label,
      carLabel: leaf.carLabel,
      vehicle,
      parts,
    },
  })
}
