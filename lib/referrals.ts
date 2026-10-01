import { randomInt } from "crypto"
import { trackOptedInUser } from "@/lib/analytics"
import { appUrl } from "@/lib/config"
import { prisma } from "@/lib/db"
import {
  checkTwilioVerification,
  devPhoneCodesAllowed,
  hashPhoneCode,
  normalizePhone,
  sendTwilioVerification,
  twilioConfigured,
} from "@/lib/phone"
export const REFERRAL_BONUS = 5
export const REFERRAL_MONTHLY_CAP = 10

const CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"

export function referralLink(code: string) {
  return `${appUrl()}/invite/${code}`
}

export async function ensureReferralCode(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user) return null
  if (user.referralCode) return user.referralCode
  for (let attempt = 0; attempt < 6; attempt++) {
    const code = randomCode()
    try {
      await prisma.user.update({ where: { id: userId }, data: { referralCode: code } })
      return code
    } catch (error) {
      if (!isUnique(error)) throw error
    }
  }
  throw new Error("Could not assign a referral code")
}

export async function openUserInvite(code: string, deviceId: string) {
  const referrer = await prisma.user.findUnique({ where: { referralCode: code } })
  if (!referrer) return null
  const device = await prisma.device.findUnique({ where: { id: deviceId } })
  if (device?.userId === referrer.id) return { code, self: true as const }
  await prisma.referralVisit.upsert({
    where: { code_deviceId: { code, deviceId } },
    create: { code, deviceId, kind: "user" },
    update: {},
  })
  return { code, self: false as const }
}

export async function attributeSignup(input: {
  userId: string
  email: string
  created: boolean
  cookieHeader: string | null
}) {
  try {
    await ensureReferralCode(input.userId)
    await attachReferral({
      userId: input.userId,
      deviceId: readDeviceCookie(input.cookieHeader),
      token: readReferralCookie(input.cookieHeader),
      created: input.created,
    })
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "referral_attach_failed",
        message: error instanceof Error ? error.message : String(error),
      }),
    )
  }
}

/** First invite wins. An existing account is not attributed. */
export async function attachReferral(input: { userId: string; deviceId: string | null; token: string | null; created: boolean }) {
  if (!input.created || !input.token) return { attached: false as const }
  const user = await prisma.user.findUnique({ where: { id: input.userId } })
  if (!user || user.referredByUserId) return { attached: false as const }
  if (!input.token.startsWith("u:")) return { attached: false as const }
  const code = input.token.slice(2)
  const referrer = await prisma.user.findUnique({ where: { referralCode: code } })
  if (!referrer || referrer.id === user.id || referrer.email.toLowerCase() === user.email.toLowerCase()) {
    return { attached: false as const, reason: "self" as const }
  }
  if (input.deviceId) {
    const device = await prisma.device.findUnique({ where: { id: input.deviceId } })
    if (device?.userId === referrer.id) return { attached: false as const, reason: "self" as const }
  }
  await prisma.user.update({ where: { id: user.id }, data: { referredByUserId: referrer.id } })
  await prisma.referral.create({
    data: { referrerId: referrer.id, inviteeId: user.id, status: "joined", deviceId: input.deviceId },
  })
  return { attached: true as const, kind: "user" as const }
}

export async function issuePhoneCode(userId: string, rawPhone: string) {
  const phone = normalizePhone(rawPhone)
  if (!phone) return { ok: false as const, message: "Use a 10-digit phone number." }
  const taken = await prisma.user.findFirst({ where: { phone, NOT: { id: userId } } })
  if (taken) return { ok: false as const, message: "That phone is already verified on another account." }
  if (twilioConfigured()) {
    await sendTwilioVerification(phone)
    return { ok: true as const, delivery: "sms" as const, phone }
  }
  if (!devPhoneCodesAllowed()) {
    return { ok: false as const, message: "Phone verification is not configured yet." }
  }
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0")
  await prisma.phoneCode.create({
    data: {
      userId,
      phone,
      codeHash: hashPhoneCode(code),
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    },
  })
  return { ok: true as const, delivery: "dev" as const, phone, devCode: code }
}

export async function confirmPhoneCode(input: { userId: string; rawPhone: string; code: string; deviceId: string }) {
  const phone = normalizePhone(input.rawPhone)
  const code = input.code.trim()
  if (!phone || !/^\d{4,10}$/.test(code)) return { ok: false as const, message: "Enter the code from the text message." }
  const taken = await prisma.user.findFirst({ where: { phone, NOT: { id: input.userId } } })
  if (taken) return { ok: false as const, message: "That phone is already verified on another account." }
  if (twilioConfigured()) {
    const approved = await checkTwilioVerification(phone, code)
    if (!approved) return { ok: false as const, message: "That code is wrong or expired." }
  } else {
    const row = await prisma.phoneCode.findFirst({
      where: {
        userId: input.userId,
        phone,
        codeHash: hashPhoneCode(code),
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    })
    if (!row) return { ok: false as const, message: "That code is wrong or expired." }
    await prisma.phoneCode.update({ where: { id: row.id }, data: { usedAt: new Date() } })
  }
  await prisma.user.update({
    where: { id: input.userId },
    data: { phone, phoneVerifiedAt: new Date() },
  })
  const reward = await settleUserReferral(input.userId, input.deviceId)
  return { ok: true as const, phone, reward }
}

/**
 * Pays both sides once the friend has a verified phone and at least one finished render.
 * A month cap does not stick: the same friend can still qualify next month.
 * Self, phone, and device blocks stick.
 */
export async function settleUserReferral(userId: string, deviceId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user?.referredByUserId || !user.phoneVerifiedAt || !user.phone) return { status: "waiting" as const }
  const renders = await prisma.render.count({ where: { userId } })
  if (renders < 1) return { status: "waiting" as const }
  const referral = await prisma.referral.findUnique({ where: { inviteeId: userId } })
  if (!referral) return { status: "missing" as const }
  if (referral.status === "rewarded") return { status: "rewarded" as const }
  if (referral.status === "blocked") return { status: "blocked" as const, reason: referral.blockReason }

  const referrer = await prisma.user.findUnique({ where: { id: user.referredByUserId } })
  if (!referrer || referrer.id === user.id || (referrer.phone && referrer.phone === user.phone)) {
    await blockReferral(referral.id, "self")
    return { status: "blocked" as const, reason: "self" }
  }
  const ownedByReferrer = await prisma.device.findFirst({ where: { id: deviceId, userId: referrer.id } })
  if (ownedByReferrer) {
    await blockReferral(referral.id, "self")
    return { status: "blocked" as const, reason: "self" }
  }
  const deviceUsed = await prisma.referralClaim.findUnique({ where: { deviceId } })
  if (deviceUsed) {
    await blockReferral(referral.id, "device")
    return { status: "blocked" as const, reason: "device" }
  }
  const phoneUsed = await prisma.referralClaim.findUnique({ where: { phone: user.phone } })
  if (phoneUsed) {
    await blockReferral(referral.id, "phone")
    return { status: "blocked" as const, reason: "phone" }
  }

  const start = monthStart()
  try {
    await prisma.$transaction(async (tx) => {
      const earnedThisMonth = await tx.referral.count({
        where: { referrerId: referrer.id, status: "rewarded", rewardedAt: { gte: start } },
      })
      if (earnedThisMonth >= REFERRAL_MONTHLY_CAP) throw new Error("capped")
      await tx.referralClaim.create({
        data: { phone: user.phone!, deviceId, referralId: referral.id, referrerId: referrer.id },
      })
      await tx.user.update({ where: { id: referrer.id }, data: { bonusRemaining: { increment: REFERRAL_BONUS } } })
      await tx.user.update({ where: { id: user.id }, data: { bonusRemaining: { increment: REFERRAL_BONUS } } })
      await tx.creditEntry.create({
        data: { userId: referrer.id, deviceId, delta: REFERRAL_BONUS, reason: "referral_referrer" },
      })
      await tx.creditEntry.create({
        data: { userId: user.id, deviceId, delta: REFERRAL_BONUS, reason: "referral_friend" },
      })
      await tx.referral.update({
        where: { id: referral.id },
        data: { status: "rewarded", phone: user.phone, deviceId, rewardedAt: new Date(), blockReason: null },
      })
    })
  } catch (error) {
    if (error instanceof Error && error.message === "capped") return { status: "capped" as const }
    if (isUnique(error)) {
      await blockReferral(referral.id, "duplicate")
      return { status: "blocked" as const, reason: "duplicate" }
    }
    throw error
  }
  await trackOptedInUser(user.id, "referral_redeemed", {})
  return { status: "rewarded" as const }
}

export async function referralSummary(userId: string) {
  const code = await ensureReferralCode(userId)
  const user = await prisma.user.findUnique({ where: { id: userId } })
  const invited = code
    ? await prisma.referralVisit.count({ where: { code, kind: "user" } })
    : 0
  const joined = await prisma.referral.count({ where: { referrerId: userId, inviteeId: { not: null } } })
  const earned = await prisma.referral.count({ where: { referrerId: userId, status: "rewarded" } })
  const earnedThisMonth = await prisma.referral.count({
    where: { referrerId: userId, status: "rewarded", rewardedAt: { gte: monthStart() } },
  })
  return {
    code,
    link: code ? referralLink(code) : null,
    invited,
    joined,
    earned,
    earnedThisMonth,
    monthlyCap: REFERRAL_MONTHLY_CAP,
    rendersEarned: earned * REFERRAL_BONUS,
    bonusRemaining: user?.bonusRemaining ?? 0,
    phone: user?.phone ?? null,
    phoneVerified: Boolean(user?.phoneVerifiedAt),
    smsBody: code ? `Preview a part on your car with My Custom Ride. ${referralLink(code)}` : "",
  }
}

export function readReferralCookie(cookieHeader: string | null) {
  if (!cookieHeader) return null
  const match = cookieHeader.match(/(?:^|;\s*)sf_ref=([^;]+)/)
  if (!match?.[1]) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    return null
  }
}

export function readDeviceCookie(cookieHeader: string | null) {
  if (!cookieHeader) return null
  const match = cookieHeader.match(/(?:^|;\s*)sf_device=([^;]+)/)
  return match?.[1] ?? null
}

function randomCode() {
  let code = ""
  for (let i = 0; i < 8; i++) code += CODE_ALPHABET[randomInt(0, CODE_ALPHABET.length)]
  return code
}

function monthStart() {
  const start = new Date()
  start.setUTCDate(1)
  start.setUTCHours(0, 0, 0, 0)
  return start
}

async function blockReferral(id: string, reason: string) {
  await prisma.referral.update({ where: { id }, data: { status: "blocked", blockReason: reason } })
}

function isUnique(error: unknown) {
  return Boolean(error && typeof error === "object" && "code" in error && (error as { code: string }).code === "P2002")
}
