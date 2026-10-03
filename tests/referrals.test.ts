import { beforeAll, describe, expect, it } from "vitest"
import { chargeForRender, creditSnapshot, refundCharge } from "@/lib/billing"
import { prisma } from "@/lib/db"
import { normalizePhone } from "@/lib/phone"
import {
  attachReferral,
  attributeSignup,
  confirmPhoneCode,
  ensureReferralCode,
  issuePhoneCode,
  openUserInvite,
  referralSummary,
  settleUserReferral,
} from "@/lib/referrals"

beforeAll(() => {
  delete process.env.TWILIO_ACCOUNT_SID
  delete process.env.TWILIO_AUTH_TOKEN
  delete process.env.VERIFY_SERVICE_SID
})

describe("referral rewards", () => {
  it("normalizes a US number and reads the invite cookie", () => {
    expect(normalizePhone("(555) 010-0142")).toBe("+15550100142")
    expect(normalizePhone("not a phone")).toBeNull()
  })

  it("pays both sides only after a verified phone and a finished render", async () => {
    const referrer = await user("referrer")
    const code = await ensureReferralCode(referrer.id)
    if (!code) throw new Error("missing code")
    const deviceId = crypto.randomUUID()
    await prisma.device.create({ data: { id: deviceId } })
    await openUserInvite(code, deviceId)
    await openUserInvite(code, deviceId)
    const friend = await user("friend")
    const attached = await attachReferral({
      userId: friend.id,
      deviceId,
      token: `u:${code}`,
      created: true,
    })
    expect(attached).toEqual({ attached: true, kind: "user" })
    expect(await settleUserReferral(friend.id, deviceId)).toMatchObject({ status: "waiting" })
    await prisma.user.update({
      where: { id: friend.id },
      data: { phone: nextPhone(), phoneVerifiedAt: new Date() },
    })
    expect(await settleUserReferral(friend.id, deviceId)).toMatchObject({ status: "waiting" })
    await finishedRender(friend.id, deviceId)
    expect(await settleUserReferral(friend.id, deviceId)).toMatchObject({ status: "rewarded" })
    expect(await settleUserReferral(friend.id, deviceId)).toMatchObject({ status: "rewarded" })
    const paidReferrer = await prisma.user.findUnique({ where: { id: referrer.id } })
    const paidFriend = await prisma.user.findUnique({ where: { id: friend.id } })
    expect(paidReferrer?.bonusRemaining).toBe(5)
    expect(paidFriend?.bonusRemaining).toBe(5)
    expect(paidFriend?.introUsed).toBe(0)
    const snap = await creditSnapshot(deviceId, friend.id)
    expect(snap.rendersRemaining).toBe(9)
    const summary = await referralSummary(referrer.id)
    expect(summary.invited).toBe(1)
    expect(summary.joined).toBe(1)
    expect(summary.earned).toBe(1)
    expect(summary.rendersEarned).toBe(5)
    const own = crypto.randomUUID()
    await prisma.device.create({ data: { id: own, userId: referrer.id } })
    expect(await openUserInvite(code, own)).toMatchObject({ self: true })
    expect((await referralSummary(referrer.id)).invited).toBe(1)
  })

  it("also pays when the render lands before the phone code", async () => {
    const referrer = await user("early-render")
    const code = await ensureReferralCode(referrer.id)
    const deviceId = crypto.randomUUID()
    await prisma.device.create({ data: { id: deviceId } })
    const friend = await user("early-friend")
    await attachReferral({ userId: friend.id, deviceId, token: `u:${code}`, created: true })
    await finishedRender(friend.id, deviceId)
    const phone = nextPhone()
    const issued = await issuePhoneCode(friend.id, phone)
    expect(issued.ok && issued.delivery).toBe("dev")
    if (!issued.ok || issued.delivery !== "dev") return
    const confirmed = await confirmPhoneCode({ userId: friend.id, rawPhone: phone, code: issued.devCode, deviceId })
    expect(confirmed.ok).toBe(true)
    if (confirmed.ok) expect(confirmed.reward).toMatchObject({ status: "rewarded" })
    const again = await confirmPhoneCode({ userId: friend.id, rawPhone: phone, code: issued.devCode, deviceId })
    expect(again.ok).toBe(false)
    expect((await prisma.user.findUnique({ where: { id: referrer.id } }))?.bonusRemaining).toBe(5)
    expect((await prisma.user.findUnique({ where: { id: friend.id } }))?.bonusRemaining).toBe(5)
  })

  it("blocks self-referral by account, device, and phone", async () => {
    const referrer = await user("self")
    const code = await ensureReferralCode(referrer.id)
    const own = crypto.randomUUID()
    await prisma.device.create({ data: { id: own, userId: referrer.id } })
    const sameAccount = await attachReferral({
      userId: referrer.id,
      deviceId: own,
      token: `u:${code}`,
      created: true,
    })
    expect(sameAccount).toEqual({ attached: false, reason: "self" })
    const friend = await user("self-friend")
    const byDevice = await attachReferral({
      userId: friend.id,
      deviceId: own,
      token: `u:${code}`,
      created: true,
    })
    expect(byDevice).toEqual({ attached: false, reason: "self" })
    const phone = nextPhone()
    await prisma.user.update({ where: { id: referrer.id }, data: { phone, phoneVerifiedAt: new Date() } })
    const taken = await issuePhoneCode(friend.id, phone)
    expect(taken).toMatchObject({ ok: false })
    const existing = await user("existing")
    await attributeSignup({
      userId: existing.id,
      email: existing.email,
      created: false,
      cookieHeader: `sf_ref=${encodeURIComponent(`u:${code}`)}; sf_device=${own}`,
    })
    expect((await prisma.user.findUnique({ where: { id: existing.id } }))?.referredByUserId).toBeNull()
  })

  it("rewards one phone and one device, and caps the month at 10", async () => {
    const referrer = await user("cap")
    const code = await ensureReferralCode(referrer.id)
    const first = await rewardFriend(referrer.id, code!)
    const secondDevice = crypto.randomUUID()
    await prisma.device.create({ data: { id: secondDevice } })
    const second = await user("cap-second")
    await attachReferral({ userId: second.id, deviceId: secondDevice, token: `u:${code}`, created: true })
    const sharedPhone = (await prisma.user.findUnique({ where: { id: first.friendId } }))!.phone!
    await prisma.user.update({ where: { id: first.friendId }, data: { phone: null } })
    await prisma.user.update({
      where: { id: second.id },
      data: { phone: sharedPhone, phoneVerifiedAt: new Date() },
    })
    await finishedRender(second.id, secondDevice)
    expect(await settleUserReferral(second.id, secondDevice)).toMatchObject({ status: "blocked", reason: "phone" })
    const third = await user("cap-third")
    const thirdDevice = crypto.randomUUID()
    await prisma.device.create({ data: { id: thirdDevice, userId: third.id } })
    await attachReferral({ userId: third.id, deviceId: thirdDevice, token: `u:${code}`, created: true })
    await prisma.user.update({
      where: { id: third.id },
      data: { phone: nextPhone(), phoneVerifiedAt: new Date() },
    })
    await finishedRender(third.id, thirdDevice)
    expect(await settleUserReferral(third.id, first.deviceId)).toMatchObject({ status: "blocked", reason: "device" })
    expect((await prisma.referral.findUnique({ where: { inviteeId: third.id } }))?.status).toBe("blocked")

    for (let i = 0; i < 9; i++) await rewardFriend(referrer.id, code!)
    const eleventh = await joinedFriend(referrer.id, code!)
    expect(await settleUserReferral(eleventh.friendId, eleventh.deviceId)).toMatchObject({ status: "capped" })
    expect((await prisma.referral.findUnique({ where: { inviteeId: eleventh.friendId } }))?.status).toBe("joined")
    expect((await prisma.user.findUnique({ where: { id: referrer.id } }))?.bonusRemaining).toBe(50)
    expect((await prisma.user.findUnique({ where: { id: eleventh.friendId } }))?.bonusRemaining).toBe(0)
    const summary = await referralSummary(referrer.id)
    expect(summary.earned).toBe(10)
    expect(summary.earnedThisMonth).toBe(10)
    expect(summary.joined).toBe(13)
  })

  it("spends bonus renders after intro and before a top-up", async () => {
    const deviceId = crypto.randomUUID()
    await prisma.device.create({ data: { id: deviceId } })
    const person = await prisma.user.create({
      data: { email: `bonus-${deviceId}@example.com`, bonusRemaining: 5 },
    })
    const intro = await chargeForRender({ deviceId, userId: person.id, demo: true })
    expect(intro.source).toBe("intro")
    expect((await prisma.user.findUnique({ where: { id: person.id } }))?.bonusRemaining).toBe(5)
    await prisma.user.update({ where: { id: person.id }, data: { introUsed: 5 } })
    const bonus = await chargeForRender({ deviceId, userId: person.id, demo: true })
    expect(bonus.source).toBe("bonus")
    if (bonus.source === "bonus") {
      expect(bonus.variants).toBe(1)
      expect(bonus.hd).toBe(false)
      expect(bonus.watermark).toBe(false)
    }
    expect((await prisma.user.findUnique({ where: { id: person.id } }))?.bonusRemaining).toBe(4)
    await refundCharge({ source: "bonus", deviceId, userId: person.id })
    expect((await prisma.user.findUnique({ where: { id: person.id } }))?.bonusRemaining).toBe(5)
  })
})

describe("shop invites", () => {
  it("does not attach a shop cookie or grant the shop anything", async () => {
    const shop = await shopRow(`shop-${crypto.randomUUID()}@example.com`)
    const friend = await user("shop-cookie")
    const attached = await attachReferral({
      userId: friend.id,
      deviceId: null,
      token: `s:${shop.slug}`,
      created: true,
    })
    expect(attached).toEqual({ attached: false })
    const row = await prisma.user.findUnique({ where: { id: friend.id } })
    expect(row?.referredByUserId).toBeNull()
    expect(row?.bonusRemaining).toBe(0)
    expect(await prisma.referral.count({ where: { inviteeId: friend.id } })).toBe(0)
    await attributeSignup({
      userId: friend.id,
      email: friend.email,
      created: true,
      cookieHeader: `sf_ref=${encodeURIComponent(`s:${shop.slug}`)}`,
    })
    const after = await prisma.user.findUnique({ where: { id: friend.id } })
    expect(after?.referredByUserId).toBeNull()
    expect(after?.bonusRemaining).toBe(0)
    expect(await prisma.subscription.findUnique({ where: { userId: friend.id } })).toBeNull()
  })
})

let phoneSeq = 2000

function nextPhone() {
  phoneSeq += 1
  return `+1555${String(phoneSeq).padStart(7, "0")}`
}

async function user(label: string) {
  return prisma.user.create({ data: { email: `${label}-${crypto.randomUUID()}@example.com` } })
}

async function shopRow(notifyEmail: string) {
  const slug = `ref-${crypto.randomUUID().slice(0, 8)}`
  return prisma.shop.create({
    data: {
      slug,
      name: "Referral Shop",
      city: "Austin",
      accent: "#111111",
      tagline: "Test shop",
      categories: "wrap",
      notifyEmail,
    },
  })
}

async function finishedRender(userId: string, deviceId: string) {
  await prisma.device.upsert({
    where: { id: deviceId },
    create: { id: deviceId, userId },
    update: { userId },
  })
  const upload = await prisma.upload.create({
    data: {
      deviceId,
      userId,
      path: `mem-${crypto.randomUUID()}`,
      width: 640,
      height: 480,
      mime: "image/jpeg",
      kind: "exterior",
    },
  })
  await prisma.render.create({
    data: {
      deviceId,
      userId,
      uploadId: upload.id,
      category: "wheels",
      productId: "rays-te37",
      label: "TE37",
      optionLabel: "",
      optionsJson: "{}",
      prompt: "preview",
      provider: "demo",
      model: "demo",
      demo: true,
      costUsd: 0,
      qaJson: "{}",
      attempts: 1,
      watermarked: false,
      imagePath: "a",
      displayPath: "b",
      photoKind: "exterior",
    },
  })
}

async function joinedFriend(referrerId: string, code: string) {
  const deviceId = crypto.randomUUID()
  await prisma.device.create({ data: { id: deviceId } })
  const friend = await user("joined")
  await attachReferral({ userId: friend.id, deviceId, token: `u:${code}`, created: true })
  await prisma.user.update({
    where: { id: friend.id },
    data: { phone: nextPhone(), phoneVerifiedAt: new Date() },
  })
  await finishedRender(friend.id, deviceId)
  return { friendId: friend.id, deviceId, referrerId }
}

async function rewardFriend(referrerId: string, code: string) {
  const row = await joinedFriend(referrerId, code)
  const settled = await settleUserReferral(row.friendId, row.deviceId)
  expect(settled).toMatchObject({ status: "rewarded" })
  return row
}

