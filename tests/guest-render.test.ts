import { afterEach, describe, expect, it } from "vitest"
import { prisma } from "@/lib/db"
import {
  attachGuestRender,
  guestDeviceHash,
  guestIpHash,
  guestDailyBudget,
  holdGuestRender,
  releaseGuestHold,
  signGuest,
  readGuestToken,
} from "@/lib/guest-render"
import { GUEST_OFFER, GUEST_SIGN_IN } from "@/lib/guest-copy"
import { chargeForRender, creditSnapshot } from "@/lib/billing"

const ORIGINAL_IP = process.env.GUEST_IP_DAILY_CAP
const ORIGINAL_BUDGET = process.env.GUEST_RENDER_DAILY_CAP
const ORIGINAL_NAMED_BUDGET = process.env.GUEST_DAILY_RENDER_CAP

afterEach(() => {
  if (ORIGINAL_IP === undefined) delete process.env.GUEST_IP_DAILY_CAP
  else process.env.GUEST_IP_DAILY_CAP = ORIGINAL_IP
  if (ORIGINAL_BUDGET === undefined) delete process.env.GUEST_RENDER_DAILY_CAP
  else process.env.GUEST_RENDER_DAILY_CAP = ORIGINAL_BUDGET
  if (ORIGINAL_NAMED_BUDGET === undefined) delete process.env.GUEST_DAILY_RENDER_CAP
  else process.env.GUEST_DAILY_RENDER_CAP = ORIGINAL_NAMED_BUDGET
})

describe("guest render allowance", () => {
  it("defaults the daily guest budget to 200 and still reads the named cap", () => {
    delete process.env.GUEST_DAILY_RENDER_CAP
    delete process.env.GUEST_RENDER_DAILY_CAP
    expect(guestDailyBudget()).toBe(200)
    process.env.GUEST_DAILY_RENDER_CAP = "7"
    expect(guestDailyBudget()).toBe(7)
  })

  it("signs a guest cookie and hashes the network instead of storing it", async () => {
    const token = await signGuest("11111111-1111-4111-8111-111111111111")
    expect(await readGuestToken(token)).toBe("11111111-1111-4111-8111-111111111111")
    expect(await readGuestToken("not-a-token")).toBeNull()
    const ip = "203.0.113.10"
    expect(guestIpHash(ip)).not.toContain(ip)
    expect(guestDeviceHash("device-a", "TestBrowser")).toBe(guestDeviceHash("device-a", "TestBrowser"))
    expect(guestDeviceHash("device-a", "TestBrowser")).not.toBe(guestDeviceHash("device-b", "TestBrowser"))
    expect(GUEST_OFFER).toBe("1 free render, no sign-in")
    expect(GUEST_SIGN_IN).toBe("Sign in with Google to save it and get 3 more free")
  })

  it("allows one render per guest, device, and IP, then stops for the daily budget", async () => {
    process.env.GUEST_IP_DAILY_CAP = "1"
    process.env.GUEST_RENDER_DAILY_CAP = "2"
    const device = "22222222-2222-4222-8222-222222222222"
    const first = await holdGuestRender({ guestId: "guest-one", deviceId: device, ip: "198.51.100.8", userAgent: "TestBrowser" })
    expect(first.ok).toBe(true)
    const again = await holdGuestRender({ guestId: "guest-one", deviceId: device, ip: "198.51.100.8", userAgent: "TestBrowser" })
    expect(again.ok).toBe(false)
    if (!again.ok) expect(again.code).toBe("guest_used")

    await releaseGuestHold("guest-one")
    const retry = await holdGuestRender({ guestId: "guest-one", deviceId: device, ip: "198.51.100.8", userAgent: "TestBrowser" })
    expect(retry.ok).toBe(true)
    await prisma.guestClaim.update({ where: { id: "guest-one" }, data: { status: "saved", renderId: "render-one" } })

    const clearedCookies = await holdGuestRender({
      guestId: "guest-two",
      deviceId: "33333333-3333-4333-8333-333333333333",
      ip: "198.51.100.8",
      userAgent: "TestBrowser",
    })
    expect(clearedCookies.ok).toBe(false)
    if (!clearedCookies.ok) expect(clearedCookies.message).toContain("network")

    process.env.GUEST_IP_DAILY_CAP = "5"
    const sameDevice = await holdGuestRender({
      guestId: "guest-three",
      deviceId: device,
      ip: "198.51.100.9",
      userAgent: "TestBrowser",
    })
    expect(sameDevice.ok).toBe(false)

    const other = await holdGuestRender({
      guestId: "guest-four",
      deviceId: "44444444-4444-4444-8444-444444444444",
      ip: "198.51.100.20",
      userAgent: "TestBrowser",
    })
    expect(other.ok).toBe(true)
    await prisma.guestClaim.update({ where: { id: "guest-four" }, data: { status: "saved", renderId: "render-four" } })
    const overBudget = await holdGuestRender({
      guestId: "guest-five",
      deviceId: "55555555-5555-4555-8555-555555555555",
      ip: "198.51.100.21",
      userAgent: "TestBrowser",
    })
    expect(overBudget.ok).toBe(false)
    if (!overBudget.ok) expect(overBudget.message).toContain("full")
  })

  it("attaches the guest render to the garage and leaves four intro renders", async () => {
    const deviceId = crypto.randomUUID()
    await prisma.device.create({ data: { id: deviceId } })
    const upload = await prisma.upload.create({
      data: { deviceId, path: "/tmp/guest.jpg", width: 10, height: 10, mime: "image/jpeg", kind: "exterior" },
    })
    const render = await prisma.render.create({
      data: {
        deviceId,
        uploadId: upload.id,
        category: "wheels",
        productId: "enkei-rpf1",
        label: "Enkei",
        optionLabel: "Gold",
        optionsJson: "{}",
        prompt: "test",
        provider: "demo",
        model: "demo",
        costUsd: 0,
        qaJson: "{}",
        attempts: 1,
        watermarked: false,
        imagePath: "/tmp/guest-clean.jpg",
        displayPath: "/tmp/guest-display.jpg",
        photoKind: "exterior",
        entitlement: "guest",
      },
    })
    const guestId = crypto.randomUUID()
    await prisma.guestClaim.create({
      data: { id: guestId, deviceHash: "hash-device", ipHash: "hash-ip", status: "saved", renderId: render.id },
    })
    const user = await prisma.user.create({ data: { email: `guest-${guestId}@example.com` } })
    const token = await signGuest(guestId)
    const attached = await attachGuestRender(user.id, `sf_guest=${token}`)
    expect(attached.attached).toBe(1)
    const saved = await prisma.render.findUnique({ where: { id: render.id } })
    expect(saved?.userId).toBe(user.id)
    expect(saved?.entitlement).toBe("intro")
    const fresh = await prisma.user.findUnique({ where: { id: user.id } })
    expect(fresh?.introUsed).toBe(1)
    const snap = await creditSnapshot(deviceId, user.id)
    expect(snap.introRemaining).toBe(3)
    expect(snap.introAllowance).toBe(4)
    const second = await attachGuestRender(user.id, `sf_guest=${token}`)
    expect(second.attached).toBe(1)
    expect((await prisma.user.findUnique({ where: { id: user.id } }))?.introUsed).toBe(1)
    for (let index = 0; index < 3; index++) {
      expect((await chargeForRender({ deviceId, userId: user.id, demo: true })).source).toBe("intro")
    }
    expect((await creditSnapshot(deviceId, user.id)).introRemaining).toBe(0)
    expect(await chargeForRender({ deviceId, userId: user.id, demo: true })).toEqual({ source: "none", code: "payment_required" })
  })
})

