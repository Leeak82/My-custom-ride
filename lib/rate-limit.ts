import { prisma } from "@/lib/db"

export async function hitRateLimit(key: string, limit: number, windowSec: number) {
  const now = Math.floor(Date.now() / 1000)
  const windowStart = now - (now % windowSec)
  const row = await prisma.rateBucket.findUnique({ where: { key } })
  if (!row || row.windowStart !== windowStart) {
    await prisma.rateBucket.upsert({
      where: { key },
      create: { key, windowStart, count: 1 },
      update: { windowStart, count: 1 },
    })
    return false
  }
  if (row.count >= limit) return true
  await prisma.rateBucket.update({ where: { key }, data: { count: { increment: 1 } } })
  return false
}
