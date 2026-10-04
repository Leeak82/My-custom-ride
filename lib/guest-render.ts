import { createHash } from "crypto"
import { MAX_RENDER_MODS } from "@/lib/studio-flow"
import { SignJWT, jwtVerify } from "jose"
import { sessionSecret, cookieBase } from "@/lib/config"
import { prisma } from "@/lib/db"
import { GUEST_SIGN_IN } from "@/lib/guest-copy"
import type { NextResponse } from "next/server"

export const GUEST_COOKIE = "sf_guest"
const HOLD_MS = 3 * 60 * 1000

export function guestIpDailyCap() {
  return positiveCap(process.env.GUEST_IP_DAILY_CAP, 1)
}

export function guestDailyBudget() {
  const named = process.env.GUEST_DAILY_RENDER_CAP
  if (named !== undefined && named.trim() !== "") return positiveCap(named, 200)
  const previous = process.env.GUEST_RENDER_DAILY_CAP
  if (previous !== undefined && previous.trim() !== "") return positiveCap(previous, 200)
  return 200
}

function positiveCap(raw: string | undefined, fallback: number) {
  if (raw === undefined || raw.trim() === "") return fallback
  const value = Number(raw)
  if (!Number.isFinite(value) || value < 0) return fallback
  return Math.floor(value)
}

export function hashGuestValue(kind: string, value: string) {
  return createHash("sha256").update(sessionSecret()).update(kind).update(value).digest("hex")
}

export function guestDeviceHash(deviceId: string, userAgent: string) {
  return hashGuestValue("device", `${deviceId}\n${userAgent.slice(0, 200)}`)
}

export function guestIpHash(ip: string) {
  return hashGuestValue("ip", ip.trim() || "local")
}

export function readCookie(header: string | null | undefined, name: string) {
  if (!header) return undefined
  const match = header.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`))
  if (!match?.[1]) return undefined
  try {
    return decodeURIComponent(match[1])
  } catch {
    return match[1]
  }
}

export async function signGuest(guestId: string) {
  return new SignJWT({ gid: guestId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(sessionSecret())
}

export async function readGuestToken(token: string | undefined) {
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, sessionSecret())
    if (typeof payload.gid !== "string" || payload.gid.length < 16) return null
    return payload.gid
  } catch {
    return null
  }
}

export async function beginGuest(request: Request) {
  const existing = await readGuestToken(readCookie(request.headers.get("cookie"), GUEST_COOKIE))
  if (existing) return { guestId: existing, token: null as string | null }
  const guestId = crypto.randomUUID()
  return { guestId, token: await signGuest(guestId) }
}

export function withGuest(response: NextResponse, token: string | null) {
  if (token) response.cookies.set(GUEST_COOKIE, token, { ...cookieBase(), maxAge: 60 * 60 * 24 * 30 })
  return response
}

export type GuestDenial = { ok: false; status: number; code: "guest_used" | "guest_limited"; message: string }

function dayStart() {
  const day = new Date()
  day.setUTCHours(0, 0, 0, 0)
  return day
}

function denial(code: GuestDenial["code"], message: string): GuestDenial {
  return { ok: false, status: 402, code, message }
}

/** Photo check and the assistant stay available while this guest still has, or just used, the one render. */
export async function guestToolAccess(input: { guestId: string; deviceId: string; ip: string; userAgent: string }) {
  await releaseStaleGuestHolds()
  const deviceHash = guestDeviceHash(input.deviceId, input.userAgent)
  const ipHash = guestIpHash(input.ip)
  const own = await prisma.guestClaim.findUnique({ where: { id: input.guestId } })
  if (own?.status === "saved" || own?.renderId) return { ok: true as const, state: "spent" as const }
  if (own?.status === "held") return { ok: true as const, state: "open" as const }
  const blocked = await blockedBySomeoneElse({ guestId: input.guestId, deviceHash, ipHash })
  if (blocked) return blocked
  return { ok: true as const, state: "open" as const }
}

export async function holdGuestRender(input: { guestId: string; deviceId: string; ip: string; userAgent: string }) {
  const deviceHash = guestDeviceHash(input.deviceId, input.userAgent)
  const ipHash = guestIpHash(input.ip)
  const day = dayStart()
  const dayKey = day.toISOString().slice(0, 10)
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`guest:${dayKey}`}))`
    const cutoff = new Date(Date.now() - HOLD_MS)
    await tx.guestClaim.updateMany({
      where: { status: "held", renderId: null, updatedAt: { lt: cutoff } },
      data: { status: "released" },
    })
    const own = await tx.guestClaim.findUnique({ where: { id: input.guestId } })
    if (own?.status === "saved" || own?.renderId) return denial("guest_used", GUEST_SIGN_IN)
    if (own?.status === "held") return denial("guest_used", "That free render is already running.")
    const blocked = await blockedBySomeoneElse({ guestId: input.guestId, deviceHash, ipHash, day, db: tx })
    if (blocked) return blocked
    const budget = guestDailyBudget()
    if (budget <= 0) return denial("guest_limited", `Today's free renders are full. ${GUEST_SIGN_IN}`)
    const usedToday = await tx.guestClaim.count({
      where: { status: { in: ["held", "saved"] }, createdAt: { gte: day } },
    })
    if (usedToday >= budget) return denial("guest_limited", `Today's free renders are full. ${GUEST_SIGN_IN}`)
    await tx.guestClaim.upsert({
      where: { id: input.guestId },
      create: { id: input.guestId, deviceHash, ipHash, status: "held" },
      update: { deviceHash, ipHash, status: "held", renderId: null },
    })
    return { ok: true as const }
  })
}

async function blockedBySomeoneElse(input: {
  guestId: string
  deviceHash: string
  ipHash: string
  day?: Date
  db?: Pick<typeof prisma, "guestClaim">
}): Promise<GuestDenial | null> {
  const db = input.db ?? prisma
  const day = input.day ?? dayStart()
  const deviceUsed = await db.guestClaim.findFirst({
    where: { deviceHash: input.deviceHash, id: { not: input.guestId }, status: "saved" },
    select: { id: true },
  })
  if (deviceUsed) return denial("guest_used", GUEST_SIGN_IN)
  const cap = guestIpDailyCap()
  if (cap <= 0) return denial("guest_limited", `This network already used today's free render. ${GUEST_SIGN_IN}`)
  const ipUsed = await db.guestClaim.count({
    where: {
      ipHash: input.ipHash,
      id: { not: input.guestId },
      status: { in: ["held", "saved"] },
      createdAt: { gte: day },
    },
  })
  if (ipUsed >= cap) return denial("guest_limited", `This network already used today's free render. ${GUEST_SIGN_IN}`)
  return null
}

/**
 * Later mods in the same build reuse the one guest render.
 * The claim must already point at a render in this parent chain, and the chain must be under 4 mods.
 */
export async function reuseGuestStack(input: { guestId: string; parentRenderId: string }) {
  const claim = await prisma.guestClaim.findUnique({ where: { id: input.guestId } })
  if (!claim?.renderId || (claim.status !== "saved" && claim.status !== "held")) {
    return { ok: false as const, reason: "fresh" as const }
  }
  const ids: string[] = []
  let current: string | null = input.parentRenderId
  while (current && ids.length < MAX_RENDER_MODS + 2) {
    ids.push(current)
    const row: { parentRenderId: string | null } | null = await prisma.render.findUnique({
      where: { id: current },
      select: { parentRenderId: true },
    })
    if (!row) return { ok: false as const, reason: "fresh" as const }
    current = row.parentRenderId
  }
  if (!ids.includes(claim.renderId)) return { ok: false as const, reason: "fresh" as const }
  if (ids.length >= MAX_RENDER_MODS) return { ok: false as const, reason: "full" as const }
  return { ok: true as const }
}

export async function finishGuestRender(guestId: string, renderId: string) {
  await prisma.guestClaim.updateMany({
    where: { id: guestId, status: "held" },
    data: { status: "saved", renderId },
  })
}

export async function releaseGuestHold(guestId: string) {
  await prisma.guestClaim.updateMany({
    where: { id: guestId, status: "held", renderId: null },
    data: { status: "released" },
  })
}

export async function releaseStaleGuestHolds(now = Date.now()) {
  const cutoff = new Date(now - HOLD_MS)
  await prisma.guestClaim.updateMany({
    where: { status: "held", renderId: null, updatedAt: { lt: cutoff } },
    data: { status: "released" },
  })
}

/** Move the guest render onto the signed-in account. It does not spend one of the four intro renders. */
export async function attachGuestRender(userId: string, cookieHeader: string | null) {
  const guestId = await readGuestToken(readCookie(cookieHeader, GUEST_COOKIE))
  if (!guestId) return { attached: 0 }
  const claim = await prisma.guestClaim.findUnique({ where: { id: guestId } })
  if (!claim?.renderId || claim.status !== "saved") return { attached: 0 }
  await prisma.$transaction(async (tx) => {
    await tx.render.updateMany({
      where: { userId: null, OR: [{ id: claim.renderId! }, { variantOfId: claim.renderId }] },
      data: { userId, entitlement: "intro" },
    })
    const render = await tx.render.findUnique({ where: { id: claim.renderId! }, select: { uploadId: true } })
    if (render) {
      await tx.upload.updateMany({ where: { id: render.uploadId, userId: null }, data: { userId } })
    }
  })
  return { attached: 1 }
}

