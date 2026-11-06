import { prisma } from "@/lib/db"
import { JobError } from "@/lib/render-job"

export type TrendRow = {
  at: number
  likes?: number | null
  views?: number | null
  saves?: number | null
}

export function trendEngagement(row: { likes?: number | null; views?: number | null; saves?: number | null }) {
  return (row.likes ?? 0) + (row.views ?? 0) + (row.saves ?? 0)
}

/** Likes, saves, and views win when a row has them. Otherwise newer builds come first. */
export function compareTrending<T extends TrendRow>(a: T, b: T) {
  const delta = trendEngagement(b) - trendEngagement(a)
  if (delta !== 0) return delta
  return b.at - a.at
}

export function toPublicBuild(input: {
  id: string
  title?: string | null
  carLabel?: string | null
  category?: string | null
  label?: string | null
  createdAt: Date
  handle?: string | null
  email?: string | null
  name?: string | null
  zip?: string | null
  city?: string | null
  phone?: string | null
}) {
  void input.email
  void input.name
  void input.zip
  void input.city
  void input.phone
  const handle = input.handle?.trim() || null
  return {
    id: input.id,
    title: input.title || input.carLabel || input.label || "Build",
    category: input.category || "",
    imageUrl: `/api/trending/${input.id}`,
    createdAt: input.createdAt.toISOString(),
    handle,
  }
}

export async function listTrending(limit = 24) {
  const rows = await prisma.render.findMany({
    where: { sharePublic: true },
    orderBy: { createdAt: "desc" },
    take: Math.min(Math.max(limit, 1), 48),
    select: { id: true, title: true, carLabel: true, category: true, label: true, createdAt: true },
  })
  return [...rows]
    .sort((a, b) => compareTrending({ at: a.createdAt.getTime() }, { at: b.createdAt.getTime() }))
    .map((row) => toPublicBuild({ ...row, handle: null }))
}

export async function setBuildShared(input: { renderId: string; deviceId: string; userId: string | null; share: boolean }) {
  const row = await prisma.render.findFirst({
    where: {
      id: input.renderId,
      OR: input.userId ? [{ deviceId: input.deviceId }, { userId: input.userId }] : [{ deviceId: input.deviceId }],
    },
    select: { id: true },
  })
  if (!row) throw new JobError(404, "missing_render", "That render is not on this account.")
  return prisma.render.update({
    where: { id: row.id },
    data: { sharePublic: input.share === true },
  })
}

export async function trendingImage(id: string) {
  const row = await prisma.render.findFirst({
    where: { id, sharePublic: true },
    select: { displayBytes: true, imageBytes: true },
  })
  if (!row) return null
  if (row.displayBytes?.byteLength) return Buffer.from(row.displayBytes)
  if (row.imageBytes?.byteLength) return Buffer.from(row.imageBytes)
  return null
}
