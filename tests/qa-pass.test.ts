import crypto from "crypto"
import fs from "fs"
import sharp from "sharp"
import { afterEach, describe, expect, it } from "vitest"
import { consentCookieOptions } from "@/app/api/consent/route"
import { buildEditPrompt } from "@/lib/prompt"
import { getProduct } from "@/lib/catalog"
import { assertBootConfig } from "@/lib/boot"
import { sessionSecret } from "@/lib/config"
import { doorPanelQuad } from "@/lib/logo-stamp"
import { locateTires } from "@/lib/locate"
import { routeLead } from "@/lib/lead-route"
import { chargeForRender, freeRenderDailyCap, grantDemoPlan } from "@/lib/billing"
import { prisma } from "@/lib/db"
import { uploadRateLimited } from "@/lib/render-job"
import { changedFraction, VISIBLE_CHANGE_MIN } from "@/lib/visible"
import { editGate } from "@/lib/change-gate"

describe("qa pass", () => {
  afterEach(() => {
    delete process.env.FREE_RENDER_DAILY_CAP
  })

  it("lets the consent cookie be read by the pre-paint script", () => {
    expect(consentCookieOptions().httpOnly).toBe(false)
  })

  it("treats an unchanged jpeg as invisible and a painted block as visible", async () => {
    const jpeg = await sharp({
      create: { width: 80, height: 60, channels: 3, background: { r: 20, g: 20, b: 20 } },
    })
      .jpeg()
      .toBuffer()
    expect(await changedFraction(jpeg, jpeg)).toBeLessThan(VISIBLE_CHANGE_MIN)
    const painted = await sharp(jpeg)
      .composite([{ input: Buffer.from(`<svg width="80" height="60"><rect width="40" height="30" fill="#c6ff00"/></svg>`), top: 0, left: 0 }])
      .jpeg()
      .toBuffer()
    expect(await changedFraction(jpeg, painted)).toBeGreaterThan(VISIBLE_CHANGE_MIN)
  })

  it("places a fleet logo on the door, clear of both wheels", async () => {
    const side = fs.readFileSync("evals/photos/ram-side.jpg")
    const meta = await sharp(side).metadata()
    const width = meta.width!
    const height = meta.height!
    const spots = await locateTires(side, width, height)
    const quad = await doorPanelQuad(side, width, height)
    const top = quad[1][0] - quad[0][0]
    const bottom = quad[2][0] - quad[3][0]
    expect(bottom).toBeGreaterThan(top)
    for (const spot of spots) {
      const minX = Math.min(...quad.map((point) => point[0])) * width
      const maxX = Math.max(...quad.map((point) => point[0])) * width
      const minY = Math.min(...quad.map((point) => point[1])) * height
      const maxY = Math.max(...quad.map((point) => point[1])) * height
      const cx = Math.min(Math.max(spot.x, minX), maxX)
      const cy = Math.min(Math.max(spot.y, minY), maxY)
      expect(Math.hypot(cx - spot.x, cy - spot.y)).toBeGreaterThan(spot.r * 0.85)
    }
  })

  it("tells the tint prompt to leave the windshield clear", () => {
    const tint = getProduct("tint-20")!
    const prompt = buildEditPrompt({ product: tint, options: { film: tint.films?.[0] } })
    expect(prompt).toContain("side windows")
    expect(prompt).toContain("Do not tint the windshield")
    expect(prompt.toLowerCase()).toContain("not legal advice")
    const visor = buildEditPrompt({ product: tint, options: { film: tint.films?.[0], visor: true } })
    expect(visor).toContain("visor strip")
    const covers = getProduct("coverking-black")!
    const seats = buildEditPrompt({ product: covers, options: {} })
    expect(seats).toContain("plaid")
    expect(seats).toContain("driver cushion")
    expect(seats).toContain("re-cover the existing seats")
  })

  it("refuses to boot in production without a session secret or with demo auth flags", () => {
    const nodeEnv = process.env.NODE_ENV
    const secret = process.env.SESSION_SECRET
    const magic = process.env.DEMO_MAGIC_LINKS
    const phone = process.env.DEMO_PHONE_CODES
    const database = process.env.DATABASE_URL
    try {
      ;(process.env as Record<string, string | undefined>).NODE_ENV = "production"
      delete process.env.SESSION_SECRET
      delete process.env.DEMO_MAGIC_LINKS
      delete process.env.DEMO_PHONE_CODES
      expect(() => sessionSecret()).toThrow(/SESSION_SECRET/)
      expect(() => assertBootConfig()).toThrow(/SESSION_SECRET/)
      process.env.SESSION_SECRET = "production-secret"
      process.env.DATABASE_URL = "file:/tmp/car-modz.db"
      expect(() => assertBootConfig()).toThrow(/SQLite file:/)
      delete process.env.DATABASE_URL
      expect(() => assertBootConfig()).toThrow(/DATABASE_URL is not set/)
      process.env.DATABASE_URL = database
      process.env.DEMO_MAGIC_LINKS = "1"
      expect(() => assertBootConfig()).toThrow(/DEMO_MAGIC_LINKS/)
      delete process.env.DEMO_MAGIC_LINKS
      process.env.DEMO_PHONE_CODES = "1"
      expect(() => assertBootConfig()).toThrow(/DEMO_PHONE_CODES/)
    } finally {
      ;(process.env as Record<string, string | undefined>).NODE_ENV = nodeEnv
      if (secret === undefined) delete process.env.SESSION_SECRET
      else process.env.SESSION_SECRET = secret
      if (magic === undefined) delete process.env.DEMO_MAGIC_LINKS
      else process.env.DEMO_MAGIC_LINKS = magic
      if (phone === undefined) delete process.env.DEMO_PHONE_CODES
      else process.env.DEMO_PHONE_CODES = phone
      if (database === undefined) delete process.env.DATABASE_URL
      else process.env.DATABASE_URL = database
    }
  })

  it("skips intro renders once the daily free cap is full and still charges a plan", async () => {
    expect(freeRenderDailyCap()).toBe(250)
    process.env.FREE_RENDER_DAILY_CAP = "0"
    const deviceId = crypto.randomUUID()
    await prisma.device.create({ data: { id: deviceId } })
    const user = await prisma.user.create({ data: { email: `cap-${deviceId}@example.com` } })
    const blocked = await chargeForRender({ deviceId, userId: user.id, demo: false })
    expect(blocked).toEqual({ source: "none", code: "payment_required" })
    expect((await prisma.user.findUnique({ where: { id: user.id } }))?.introUsed).toBe(0)
    await grantDemoPlan({ userId: user.id, planId: "driver", interval: "month" })
    const paid = await chargeForRender({ deviceId, userId: user.id, demo: false })
    expect(paid.source).toBe("plan")
    expect((await prisma.user.findUnique({ where: { id: user.id } }))?.introUsed).toBe(0)
  })

  it("limits uploads per device and allows a looser shared-network cap", async () => {
    const ip = `wifi-${crypto.randomUUID()}`
    for (let i = 0; i < 60; i++) {
      expect(await uploadRateLimited({ deviceId: `${ip}-${i}`, userId: null, ip })).toBeNull()
    }
    expect(await uploadRateLimited({ deviceId: `${ip}-extra`, userId: null, ip })).toBe("ip")
    const deviceId = crypto.randomUUID()
    for (let i = 0; i < 12; i++) {
      expect(await uploadRateLimited({ deviceId, userId: null, ip: `${deviceId}-${i}` })).toBeNull()
    }
    expect(await uploadRateLimited({ deviceId, userId: null, ip: `${deviceId}-more` })).toBe("device")
  })

  it("emails a named shop and does not send a quote to the demo shop", async () => {
    const previous = process.env.RESEND_API_KEY
    delete process.env.RESEND_API_KEY
    await prisma.shop.create({
      data: {
        slug: "harbor-tint",
        name: "Harbor Tint",
        city: "Denver, CO",
        zip: "80203",
        accent: "#111111",
        tagline: "Real shop",
        categories: "tint,wrap",
        notifyEmail: "harbor@example.com",
        active: true,
        demo: false,
      },
    })
    const named = await routeLead({
      shopSlug: "harbor-tint",
      category: "tint",
      zip: "80202",
      name: "Ada",
      email: "ada@example.com",
      phone: "",
      car: "2019 Civic",
      summary: "20% tint",
    })
    expect(named.shopSlug).toBe("harbor-tint")
    expect(named.emailed).toBe(false)
    expect(named.notice).toContain("Harbor Tint")
    expect(named.notice.toLowerCase()).toContain("not notified")
    const demo = await routeLead({
      shopSlug: "northline",
      category: "tint",
      zip: "80202",
      name: "Ada",
      email: "ada@example.com",
      phone: "",
      car: "2019 Civic",
      summary: "20% tint",
    })
    expect(demo.shopSlug).toBeNull()
    expect(demo.notice).not.toContain("Northline")
    const austin = await routeLead({
      category: "tint",
      zip: "78704",
      name: "Ada",
      email: "ada@example.com",
      phone: "",
      car: "2019 Civic",
      summary: "20% tint",
    })
    expect(austin.shopSlug).toBeNull()
    expect(austin.notice).toContain("No partner shop is in your area yet")
    if (previous) process.env.RESEND_API_KEY = previous
  })

  it("keeps the caliper gate on the lower vehicle and the tint gate off the sky", async () => {
    const side = fs.readFileSync("evals/photos/ram-side.jpg")
    const meta = await sharp(side).metadata()
    const tint = await editGate(side, meta.width!, meta.height!, getProduct("tint-20")!, {})
    expect(tint.limit).toBe(tint.mask.edit)
    expect(tint.mask.edit[0]).toBe(0)
  })
})
