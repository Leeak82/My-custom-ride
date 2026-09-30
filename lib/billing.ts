import { FREE_RENDERS, getPack } from "@/lib/config"
import { prisma } from "@/lib/db"

export async function creditSnapshot(deviceId: string, userId: string | null) {
  const device = await prisma.device.findUnique({ where: { id: deviceId } })
  const freeUsed = device?.freeUsed ?? 0
  const paidCredits = userId ? await paidBalance(userId) : 0
  return {
    freeAllowance: FREE_RENDERS,
    freeRemaining: Math.max(0, FREE_RENDERS - freeUsed),
    paidCredits,
    signedIn: Boolean(userId),
  }
}

export async function paidBalance(userId: string) {
  const agg = await prisma.creditEntry.aggregate({
    where: { userId },
    _sum: { delta: true },
  })
  return agg._sum.delta ?? 0
}

export async function chargeForRender(input: { deviceId: string; userId: string | null; demo: boolean }) {
  return prisma.$transaction(async (tx) => {
    const device = await tx.device.findUnique({ where: { id: input.deviceId } })
    if (!device) return { source: "none" as const, code: "payment_required" as const }
    const freeLeft = device.freeUsed < FREE_RENDERS
    let freePaused = false
    if (freeLeft && !input.demo) {
      const cap = Number(process.env.FREE_RENDER_DAILY_CAP || 250)
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000)
      const used = await tx.render.count({
        where: { watermarked: true, demo: false, createdAt: { gte: since } },
      })
      if (used >= cap) freePaused = true
    }
    if (freeLeft && !freePaused) {
      const updated = await tx.device.updateMany({
        where: { id: input.deviceId, freeUsed: { lt: FREE_RENDERS } },
        data: { freeUsed: { increment: 1 } },
      })
      if (updated.count === 1) return { source: "free" as const, watermark: true }
    }
    if (input.userId) {
      const agg = await tx.creditEntry.aggregate({
        where: { userId: input.userId },
        _sum: { delta: true },
      })
      if ((agg._sum.delta ?? 0) >= 1) {
        await tx.creditEntry.create({
          data: {
            userId: input.userId,
            deviceId: input.deviceId,
            delta: -1,
            reason: "render",
          },
        })
        return { source: "paid" as const, watermark: false }
      }
    }
    if (freePaused) return { source: "none" as const, code: "free_paused" as const }
    return { source: "none" as const, code: "payment_required" as const }
  })
}

export async function refundCharge(input: {
  source: "free" | "paid"
  deviceId: string
  userId: string | null
}) {
  if (input.source === "free") {
    await prisma.device.updateMany({
      where: { id: input.deviceId, freeUsed: { gt: 0 } },
      data: { freeUsed: { decrement: 1 } },
    })
    return
  }
  if (input.userId) {
    await prisma.creditEntry.create({
      data: {
        userId: input.userId,
        deviceId: input.deviceId,
        delta: 1,
        reason: "refund_failed_render",
      },
    })
  }
}

export async function grantPack(input: {
  userId: string
  packId: string
  stripeEventId: string
  amountCents?: number | null
}) {
  const pack = getPack(input.packId)
  if (!pack) return { ok: false as const, message: "Unknown pack" }
  if (input.amountCents != null && input.amountCents !== pack.amountCents) {
    return { ok: false as const, message: "Payment amount does not match the pack" }
  }
  try {
    await prisma.creditEntry.create({
      data: {
        userId: input.userId,
        delta: pack.credits,
        reason: "pack_purchase",
        stripeEventId: input.stripeEventId,
        packId: pack.id,
      },
    })
    return { ok: true as const, granted: true, credits: pack.credits }
  } catch (error) {
    if (isUnique(error)) return { ok: true as const, granted: false, credits: pack.credits }
    throw error
  }
}

export async function grantDemoPack(input: { userId: string; packId: string }) {
  if (process.env.STRIPE_SECRET_KEY) {
    return { ok: false as const, message: "Stripe is configured. Use Checkout." }
  }
  const pack = getPack(input.packId)
  if (!pack) return { ok: false as const, message: "Unknown pack" }
  const prior = await prisma.creditEntry.count({
    where: { userId: input.userId, reason: "demo_pack" },
  })
  if (prior >= 8) return { ok: false as const, message: "Demo pack limit reached on this account." }
  await prisma.creditEntry.create({
    data: {
      userId: input.userId,
      delta: pack.credits,
      reason: "demo_pack",
      packId: pack.id,
      stripeEventId: `demo:${input.userId}:${crypto.randomUUID()}`,
    },
  })
  return { ok: true as const, granted: true, credits: pack.credits }
}

function isUnique(error: unknown) {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "P2002")
}
