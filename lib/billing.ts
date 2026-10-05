import { trackOptedInUser } from "@/lib/analytics"
import { demoBillingAllowed } from "@/lib/billing-mode"
import { prisma } from "@/lib/db"
import { releaseGuestHold } from "@/lib/guest-render"
import {
  getPlan,
  INTRO_RENDERS,
  PLANS,
  TOPUP,
  type ConsumerPlanId,
  type Plan,
} from "@/lib/plans"

export type Charge =
  | {
      source: "intro" | "plan" | "bonus" | "topup" | "guest" | "cache" | "stack"
      watermark: false
      variants: 1 | 2
      hd: boolean
      priority: boolean
      logo: boolean
      commercial: boolean
      planId: string | null
      /** Set when source is "stack": the charged root whose build slot this render reserved. */
      stackRootId?: string
    }
  | { source: "none"; code: "auth_required" | "payment_required" }

export function freeRenderDailyCap() {
  const raw = process.env.FREE_RENDER_DAILY_CAP
  if (raw === undefined || raw.trim() === "") return 250
  const value = Number(raw)
  if (!Number.isFinite(value) || value < 0) return 250
  return Math.floor(value)
}

const INTRO_FEATURES = {
  variants: 2 as const,
  hd: false,
  priority: true,
  logo: true,
  commercial: true,
}

function unlimitedRenderEmails() {
  return new Set((process.env.UNLIMITED_RENDER_EMAILS || "").split(",").map((email) => email.trim().toLowerCase()).filter(Boolean))
}

export function isUnlimitedRenderEmail(email: string | null | undefined) {
  return Boolean(email && unlimitedRenderEmails().has(email.toLowerCase()))
}

export async function creditSnapshot(deviceId: string, userId: string | null) {
  if (!userId) {
    return emptySnapshot(false, deviceId)
  }
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { subscription: true },
  })
  if (!user) return emptySnapshot(false, deviceId)
  const sub = user.subscription ? await rollIfDue(user.subscription) : null
  const unlimited = isUnlimitedRenderEmail(user.email)
  const plan = sub && sub.status === "active" ? getPlan(sub.planId) : null
  const introRemaining = Math.max(0, INTRO_RENDERS - user.introUsed)
  const planRemaining = plan && sub ? Math.max(0, plan.rendersPerMonth - sub.rendersUsed) : 0
  const features = introRemaining > 0 ? INTRO_FEATURES : plan ? featuresOf(plan) : driverFloor()
  return {
    signedIn: true,
    unlimited,
    introAllowance: INTRO_RENDERS,
    introRemaining,
    planId: plan?.id ?? null,
    planName: plan?.name ?? null,
    interval: sub?.status === "active" ? sub.interval : null,
    status: sub?.status ?? null,
    planAllowance: plan?.rendersPerMonth ?? 0,
    planRemaining,
    topupRemaining: user.topupRemaining,
    bonusRemaining: user.bonusRemaining,
    rendersRemaining: unlimited ? Number.MAX_SAFE_INTEGER : introRemaining + planRemaining + user.bonusRemaining + user.topupRemaining,
    variants: features.variants,
    hd: features.hd,
    priority: features.priority,
    logo: features.logo || introRemaining > 0,
    commercial: features.commercial || introRemaining > 0,
    periodEnd: sub?.status === "active" ? sub.currentPeriodEnd.toISOString() : null,
    demoBilling: Boolean(sub?.demo) || (!process.env.STRIPE_SECRET_KEY && demoBillingAllowed()),
    cancelAtPeriodEnd: Boolean(sub?.cancelAtPeriodEnd),
    deviceId,
  }
}

function emptySnapshot(signedIn: boolean, deviceId = "") {
  return {
    signedIn,
    unlimited: false,
    introAllowance: INTRO_RENDERS,
    introRemaining: 0,
    planId: null,
    planName: null,
    interval: null,
    status: null,
    planAllowance: 0,
    planRemaining: 0,
    topupRemaining: 0,
    bonusRemaining: 0,
    rendersRemaining: 0,
    variants: 1 as const,
    hd: false,
    priority: false,
    logo: false,
    commercial: false,
    periodEnd: null,
    demoBilling: !process.env.STRIPE_SECRET_KEY && demoBillingAllowed(),
    cancelAtPeriodEnd: false,
    deviceId,
  }
}

function featuresOf(plan: Plan) {
  return {
    variants: plan.variants,
    hd: plan.hd,
    priority: plan.priority,
    logo: plan.logo,
    commercial: plan.commercial,
  }
}

export function guestRenderCharge() {
  return { source: "guest" as const, watermark: false as const, planId: null, ...INTRO_FEATURES, variants: 1 as const }
}

function driverFloor() {
  return featuresOf(PLANS.driver)
}

export async function chargeForRender(input: { deviceId: string; userId: string | null; demo: boolean }): Promise<Charge> {
  if (!input.userId) return { source: "none", code: "auth_required" }
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: input.userId! }, include: { subscription: true } })
    if (!user) return { source: "none" as const, code: "auth_required" as const }
    if (isUnlimitedRenderEmail(user.email)) {
      const activePlan = user.subscription?.status === "active" ? getPlan(user.subscription.planId) : null
      console.log(JSON.stringify({ event: "render_quota_bypass", userId: user.id }))
      return { source: "stack" as const, watermark: false as const, planId: activePlan?.id ?? null, ...(activePlan ? featuresOf(activePlan) : driverFloor()) }
    }
    const cap = freeRenderDailyCap()
    let introOpen = false
    if (user.introUsed < INTRO_RENDERS && cap > 0) {
      const start = new Date()
      start.setUTCHours(0, 0, 0, 0)
      const used = await tx.render.count({
        where: {
          demo: false,
          createdAt: { gte: start },
          OR: [{ entitlement: "intro" }, { watermarked: true }],
        },
      })
      introOpen = used < cap
    }
    if (introOpen) {
      const updated = await tx.user.updateMany({
        where: { id: user.id, introUsed: { lt: INTRO_RENDERS } },
        data: { introUsed: { increment: 1 } },
      })
      if (updated.count === 1) {
        return { source: "intro" as const, watermark: false as const, planId: null, ...INTRO_FEATURES }
      }
    }
    let sub = user.subscription
    if (sub && sub.status === "active" && sub.currentPeriodEnd.getTime() <= Date.now()) {
      const start = new Date()
      sub = await tx.subscription.update({
        where: { id: sub.id },
        data: {
          rendersUsed: 0,
          currentPeriodStart: start,
          currentPeriodEnd: addInterval(start, sub.interval),
        },
      })
    }
    const plan = sub && sub.status === "active" ? getPlan(sub.planId) : null
    if (plan && sub && sub.rendersUsed < plan.rendersPerMonth) {
      const updated = await tx.subscription.updateMany({
        where: { id: sub.id, rendersUsed: { lt: plan.rendersPerMonth }, status: "active" },
        data: { rendersUsed: { increment: 1 } },
      })
      if (updated.count === 1) {
        return { source: "plan" as const, watermark: false as const, planId: plan.id, ...featuresOf(plan) }
      }
    }
    if (user.bonusRemaining > 0) {
      const updated = await tx.user.updateMany({
        where: { id: user.id, bonusRemaining: { gt: 0 } },
        data: { bonusRemaining: { decrement: 1 } },
      })
      if (updated.count === 1) {
        const features = plan ? featuresOf(plan) : driverFloor()
        return { source: "bonus" as const, watermark: false as const, planId: plan?.id ?? null, ...features }
      }
    }
    if (user.topupRemaining > 0) {
      const updated = await tx.user.updateMany({
        where: { id: user.id, topupRemaining: { gt: 0 } },
        data: { topupRemaining: { decrement: 1 } },
      })
      if (updated.count === 1) {
        const features = plan ? featuresOf(plan) : driverFloor()
        return { source: "topup" as const, watermark: false as const, planId: plan?.id ?? null, ...features }
      }
    }
    return { source: "none" as const, code: "payment_required" as const }
  })
}

export async function refundCharge(input: {
  source: "intro" | "plan" | "bonus" | "topup" | "guest" | "cache" | "stack"
  deviceId: string
  userId: string | null
  guestId?: string | null
  stackRootId?: string | null
}) {
  if (input.source === "stack") {
    // A free stacked mod spent no credit. Give its build slot back so the next mod is still free.
    if (input.stackRootId) {
      await prisma.render.updateMany({ where: { id: input.stackRootId, stackUsed: { gt: 0 } }, data: { stackUsed: { decrement: 1 } } })
    }
    return
  }
  if (input.source === "cache") return
  if (input.source === "guest") {
    if (input.guestId) await releaseGuestHold(input.guestId)
    return
  }
  if (!input.userId) return
  if (input.source === "intro") {
    await prisma.user.updateMany({
      where: { id: input.userId, introUsed: { gt: 0 } },
      data: { introUsed: { decrement: 1 } },
    })
    return
  }
  if (input.source === "plan") {
    await prisma.subscription.updateMany({
      where: { userId: input.userId, rendersUsed: { gt: 0 } },
      data: { rendersUsed: { decrement: 1 } },
    })
    return
  }
  if (input.source === "bonus") {
    await prisma.user.update({
      where: { id: input.userId },
      data: { bonusRemaining: { increment: 1 } },
    })
    return
  }
  await prisma.user.update({
    where: { id: input.userId },
    data: { topupRemaining: { increment: 1 } },
  })
}

export async function grantTopup(input: { userId: string; stripeEventId: string; amountCents?: number | null }) {
  if (input.amountCents != null && input.amountCents !== TOPUP.amountCents) {
    return { ok: false as const, message: "Payment amount does not match the top-up" }
  }
  const seen = await remember(input.stripeEventId, input.userId, "topup")
  if (!seen) return { ok: true as const, granted: false, renders: TOPUP.renders }
  await prisma.user.update({
    where: { id: input.userId },
    data: { topupRemaining: { increment: TOPUP.renders } },
  })
  return { ok: true as const, granted: true, renders: TOPUP.renders }
}

export async function grantDemoTopup(input: { userId: string }) {
  if (process.env.STRIPE_SECRET_KEY) return { ok: false as const, message: "Stripe is configured. Use Checkout." }
  return grantTopup({
    userId: input.userId,
    stripeEventId: `demo-topup:${input.userId}:${crypto.randomUUID()}`,
    amountCents: TOPUP.amountCents,
  })
}

export async function grantDemoPlan(input: { userId: string; planId: string; interval: "month" | "year" }) {
  if (process.env.STRIPE_SECRET_KEY) return { ok: false as const, message: "Stripe is configured. Use Checkout." }
  const plan = getPlan(input.planId)
  if (!plan) return { ok: false as const, message: "Unknown plan" }
  const start = new Date()
  await prisma.subscription.upsert({
    where: { userId: input.userId },
    create: {
      userId: input.userId,
      planId: plan.id,
      interval: input.interval,
      status: "active",
      currentPeriodStart: start,
      currentPeriodEnd: addInterval(start, input.interval),
      rendersUsed: 0,
      demo: true,
    },
    update: {
      planId: plan.id,
      interval: input.interval,
      status: "active",
      currentPeriodStart: start,
      currentPeriodEnd: addInterval(start, input.interval),
      rendersUsed: 0,
      cancelAtPeriodEnd: false,
      demo: true,
    },
  })
  await trackOptedInUser(input.userId, "plan_purchased", { plan: plan.id, interval: input.interval })
  return { ok: true as const, planId: plan.id, interval: input.interval, demo: true }
}

export async function cancelDemoPlan(userId: string) {
  const current = await prisma.subscription.findUnique({ where: { userId } })
  await prisma.subscription.updateMany({
    where: { userId, demo: true, status: "active" },
    data: { cancelAtPeriodEnd: true, status: "canceled" },
  })
  if (current?.demo && current.status === "active") {
    await trackOptedInUser(userId, "churn", { plan: current.planId, stage: "canceled" })
  }
  return { ok: true as const }
}

export async function activateSubscription(input: {
  stripeEventId: string
  userId: string
  planId: string
  interval: "month" | "year"
  stripeCustomerId?: string | null
  stripeSubscriptionId?: string | null
  periodStart?: Date | null
  periodEnd?: Date | null
  status?: string
}) {
  const plan = getPlan(input.planId)
  if (!plan) return { ok: false as const, message: "Unknown plan" }
  const seen = await remember(input.stripeEventId, input.userId, "subscription")
  const start = input.periodStart ?? new Date()
  const end = input.periodEnd ?? addInterval(start, input.interval)
  const status = input.status === "canceled" ? "canceled" : input.status === "past_due" ? "past_due" : "active"
  if (input.stripeCustomerId) {
    await prisma.user.update({ where: { id: input.userId }, data: { stripeCustomerId: input.stripeCustomerId } })
  }
  await prisma.subscription.upsert({
    where: { userId: input.userId },
    create: {
      userId: input.userId,
      planId: plan.id,
      interval: input.interval,
      status,
      stripeSubscriptionId: input.stripeSubscriptionId,
      currentPeriodStart: start,
      currentPeriodEnd: end,
      rendersUsed: 0,
      demo: false,
    },
    update: {
      planId: plan.id,
      interval: input.interval,
      status,
      stripeSubscriptionId: input.stripeSubscriptionId ?? undefined,
      currentPeriodStart: start,
      currentPeriodEnd: end,
      cancelAtPeriodEnd: status === "canceled",
      demo: false,
      ...(seen ? { rendersUsed: 0 } : {}),
    },
  })
  if (status === "active" && seen) {
    await trackOptedInUser(input.userId, "plan_purchased", { plan: plan.id, interval: input.interval })
  }
  return { ok: true as const, granted: seen, planId: plan.id }
}

export async function resetPeriod(input: {
  stripeEventId: string
  stripeSubscriptionId: string
  periodStart: Date
  periodEnd: Date
  status?: string
}) {
  const seen = await remember(input.stripeEventId, null, "invoice")
  if (!seen) return { ok: true as const, granted: false }
  const sub = await prisma.subscription.findUnique({ where: { stripeSubscriptionId: input.stripeSubscriptionId } })
  if (!sub) return { ok: true as const, granted: false }
  const rolled = input.periodStart.getTime() > sub.currentPeriodStart.getTime()
  await prisma.subscription.update({
    where: { id: sub.id },
    data: {
      currentPeriodStart: input.periodStart,
      currentPeriodEnd: input.periodEnd,
      status: input.status === "canceled" ? "canceled" : "active",
      ...(rolled ? { rendersUsed: 0 } : {}),
    },
  })
  return { ok: true as const, granted: true, reset: rolled }
}

async function remember(stripeEventId: string, userId: string | null, kind: string) {
  try {
    await prisma.billingEvent.create({ data: { stripeEventId, userId, kind } })
    return true
  } catch (error) {
    if (isUnique(error)) return false
    throw error
  }
}

async function rollIfDue<T extends { id: string; status: string; currentPeriodEnd: Date; interval: string }>(sub: T) {
  if (sub.status !== "active" || sub.currentPeriodEnd.getTime() > Date.now()) return sub
  const start = new Date()
  return prisma.subscription.update({
    where: { id: sub.id },
    data: {
      rendersUsed: 0,
      currentPeriodStart: start,
      currentPeriodEnd: addInterval(start, sub.interval),
    },
  }) as unknown as Promise<T>
}

export async function syncSubscription(input: {
  userId: string
  planId: string
  interval: "month" | "year"
  stripeCustomerId?: string | null
  stripeSubscriptionId?: string | null
  periodStart?: Date | null
  periodEnd?: Date | null
  status?: string
  cancelAtPeriodEnd?: boolean
}) {
  const plan = getPlan(input.planId)
  if (!plan) return { ok: false as const, message: "Unknown plan" }
  const existing = await prisma.subscription.findUnique({ where: { userId: input.userId } })
  const wasCanceled = existing?.status === "canceled"
  const wasScheduled = Boolean(existing?.cancelAtPeriodEnd)
  const start = input.periodStart ?? existing?.currentPeriodStart ?? new Date()
  const end = input.periodEnd ?? existing?.currentPeriodEnd ?? addInterval(start, input.interval)
  const status = input.status === "canceled" ? "canceled" : input.status === "past_due" ? "past_due" : "active"
  if (input.stripeCustomerId) {
    await prisma.user.update({ where: { id: input.userId }, data: { stripeCustomerId: input.stripeCustomerId } })
  }
  await prisma.subscription.upsert({
    where: { userId: input.userId },
    create: {
      userId: input.userId,
      planId: plan.id,
      interval: input.interval,
      status,
      stripeSubscriptionId: input.stripeSubscriptionId,
      currentPeriodStart: start,
      currentPeriodEnd: end,
      rendersUsed: 0,
      cancelAtPeriodEnd: Boolean(input.cancelAtPeriodEnd),
      demo: false,
    },
    update: {
      planId: plan.id,
      interval: input.interval,
      status,
      stripeSubscriptionId: input.stripeSubscriptionId ?? undefined,
      currentPeriodStart: start,
      currentPeriodEnd: end,
      cancelAtPeriodEnd: Boolean(input.cancelAtPeriodEnd),
      demo: false,
    },
  })
  if (status === "canceled" && !wasCanceled) {
    await trackOptedInUser(input.userId, "churn", { plan: plan.id, stage: "canceled" })
  } else if (input.cancelAtPeriodEnd && !wasScheduled && status !== "canceled") {
    await trackOptedInUser(input.userId, "churn", { plan: plan.id, stage: "scheduled" })
  }
  return { ok: true as const, planId: plan.id }
}

export async function markSubscriptionStatus(input: {
  stripeSubscriptionId: string
  status: string
  cancelAtPeriodEnd?: boolean
}) {
  const status = input.status === "canceled" ? "canceled" : input.status === "past_due" ? "past_due" : "active"
  const existing = await prisma.subscription.findUnique({ where: { stripeSubscriptionId: input.stripeSubscriptionId } })
  await prisma.subscription.updateMany({
    where: { stripeSubscriptionId: input.stripeSubscriptionId },
    data: {
      status,
      cancelAtPeriodEnd: input.cancelAtPeriodEnd ?? status === "canceled",
    },
  })
  if (!existing) return
  if (status === "canceled" && existing.status !== "canceled") {
    await trackOptedInUser(existing.userId, "churn", { plan: existing.planId, stage: "canceled" })
  } else if ((input.cancelAtPeriodEnd ?? status === "canceled") && !existing.cancelAtPeriodEnd && status !== "canceled") {
    await trackOptedInUser(existing.userId, "churn", { plan: existing.planId, stage: "scheduled" })
  }
}

export function addInterval(start: Date, interval: string) {
  const end = new Date(start)
  if (interval === "year") end.setUTCFullYear(end.getUTCFullYear() + 1)
  else end.setUTCMonth(end.getUTCMonth() + 1)
  return end
}

function isUnique(error: unknown) {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "P2002")
}

export function planFromMetadata(metadata: Record<string, string> | null | undefined): {
  planId: ConsumerPlanId
  interval: "month" | "year"
} | null {
  const plan = getPlan(metadata?.planId)
  if (!plan) return null
  const interval = metadata?.interval === "year" ? "year" : "month"
  return { planId: plan.id, interval }
}

