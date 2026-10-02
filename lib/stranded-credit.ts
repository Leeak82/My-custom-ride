import { prisma } from "@/lib/db"

const INCIDENT_START = new Date("2026-10-02T00:00:00.000Z")
const INCIDENT_END = new Date("2026-10-02T03:00:00.000Z")

type Source = "intro" | "plan" | "bonus" | "topup"

/**
 * A restart could charge a render and then die before the row existed.
 * Refund one unexplained credit for accounts that uploaded during that window.
 */
export async function refundStrandedRenderCredits(options?: { now?: Date; start?: Date; end?: Date }) {
  const now = options?.now ?? new Date()
  const start = options?.start ?? INCIDENT_START
  const end = options?.end ?? INCIDENT_END
  if (now.getTime() > end.getTime() + 7 * 24 * 60 * 60 * 1000) return []
  const uploads = await prisma.upload.findMany({
    where: { userId: { not: null }, createdAt: { gte: start, lte: end } },
    select: { userId: true },
  })
  const userIds = [...new Set(uploads.map((row) => row.userId).filter((id): id is string => Boolean(id)))]
  const refunded: { userId: string; source: Source }[] = []
  for (const userId of userIds) {
    const source = await strandedSource(userId)
    if (!source) continue
    const marker = `stranded-render:${userId}:2026-10-02`
    const saved = await refundOnce(userId, source, marker)
    if (saved) refunded.push({ userId, source })
  }
  if (refunded.length) {
    console.log(JSON.stringify({ event: "stranded_render_refund", count: refunded.length, refunded }))
  }
  return refunded
}

async function strandedSource(userId: string): Promise<Source | null> {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { subscription: true } })
  if (!user) return null
  const introRenders = await prisma.render.count({ where: { userId, entitlement: "intro" } })
  if (user.introUsed > introRenders) return "intro"
  const planRenders = await prisma.render.count({ where: { userId, entitlement: "plan" } })
  if ((user.subscription?.rendersUsed ?? 0) > planRenders) return "plan"
  return null
}

async function refundOnce(userId: string, source: Source, marker: string) {
  try {
    await prisma.$transaction(async (tx) => {
      await tx.creditEntry.create({
        data: { userId, delta: 1, reason: "stranded-render", stripeEventId: marker },
      })
      if (source === "intro") {
        const updated = await tx.user.updateMany({
          where: { id: userId, introUsed: { gt: 0 } },
          data: { introUsed: { decrement: 1 } },
        })
        if (updated.count !== 1) throw new Error("intro balance already clear")
        return
      }
      if (source === "plan") {
        const updated = await tx.subscription.updateMany({
          where: { userId, rendersUsed: { gt: 0 } },
          data: { rendersUsed: { decrement: 1 } },
        })
        if (updated.count !== 1) throw new Error("plan balance already clear")
        return
      }
      if (source === "bonus") {
        await tx.user.update({ where: { id: userId }, data: { bonusRemaining: { increment: 1 } } })
        return
      }
      await tx.user.update({ where: { id: userId }, data: { topupRemaining: { increment: 1 } } })
    })
    return true
  } catch {
    return false
  }
}
