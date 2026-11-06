import { afterEach, describe, expect, it } from "vitest"
import { insightsReport, isInsightsAdmin, recordEvent, trackOptedInUser, trackRequest } from "@/lib/analytics"
import { assistantTopic, cleanCity, sanitizeAnalyticsProps, vehicleAnalyticsType } from "@/lib/analytics-events"
import { grantDemoPlan } from "@/lib/billing"
import { prisma } from "@/lib/db"
import { settleUserReferral, attachReferral, ensureReferralCode } from "@/lib/referrals"

afterEach(() => {
  delete process.env.POSTHOG_KEY
  delete process.env.ADMIN_EMAILS
})

describe("analytics privacy", () => {
  it("keeps vehicle type and drops personal fields", () => {
    expect(vehicleAnalyticsType({ className: "car", body: "truck" })).toBe("truck")
    expect(vehicleAnalyticsType({ className: "motorcycle" })).toBe("motorcycle")
    expect(vehicleAnalyticsType({ className: "car", body: "suv" })).toBe("car")
    const props = sanitizeAnalyticsProps("vehicle_selected", {
      make: "Ram",
      model: "1500",
      year: 2021,
      type: "truck",
      email: "a@example.com",
      phone: "+15555550100",
      zip: "78701",
      image: "data:image/jpeg;base64,aaaa",
      lat: 30.27,
      address: "1 Main St",
    })
    expect(props).toEqual({ make: "Ram", model: "1500", year: 2021, type: "truck" })
    expect(cleanCity("Austin")).toBe("Austin")
    expect(cleanCity("78701")).toBe("")
    expect(cleanCity("100 Congress Ave")).toBe("")
    expect(assistantTopic("What wheels fit a 2019 Civic, and my plate is ABC123 at 100 Main")).toBe("fitment")
    expect(sanitizeAnalyticsProps("assistant_used", { topic: assistantTopic("hello"), message: "my email is a@b.com" })).toEqual({ topic: "general" })
    expect(sanitizeAnalyticsProps("shop_quote_requested", { category: "wheels", city: "Austin", zip: "78701" })).toEqual({
      category: "wheels",
      city: "Austin",
    })
    expect(sanitizeAnalyticsProps("not_an_event", { part: "x" })).toBeNull()
    expect(sanitizeAnalyticsProps("photo_uploaded", { area: "exterior", photo: "/uploads/a.jpg", email: "a@b.com" })).toEqual({ area: "exterior" })
    expect(sanitizeAnalyticsProps("render_succeeded", { category: "wheels", part: "enkei-rpf1", imageUrl: "https://example.com/a.jpg" })).toEqual({
      category: "wheels",
      part: "enkei-rpf1",
    })
    expect(sanitizeAnalyticsProps("quote_requested", { category: "wheels", city: "Austin", email: "a@b.com", name: "Ada", phone: "+1555" })).toEqual({
      category: "wheels",
      city: "Austin",
    })
  })

  it("records opted-in aggregates and skips a declined browser", async () => {
    const device = crypto.randomUUID()
    const denied = new Request("http://localhost/api/analytics", { headers: { cookie: "sf_analytics=denied" } })
    expect(await trackRequest(denied, "part_chosen", { category: "wheels", part: "enkei-rpf1" }, device)).toEqual({ recorded: false })
    const granted = new Request("http://localhost/api/analytics", { headers: { cookie: "sf_analytics=granted" } })
    expect(await trackRequest(granted, "upload", { area: "exterior" }, device)).toEqual({ recorded: true })
    await recordEvent({ name: "render_completed", props: { category: "wheels", part: "enkei-rpf1" }, subject: device })
    await recordEvent({ name: "buy_link_clicked", props: { part: "enkei-rpf1", retailer: "Tire Rack", email: "a@b.com" }, subject: device })
    await recordEvent({ name: "shop_quote_requested", props: { category: "wheels", city: "Austin", zip: "78701" }, subject: device })
    await recordEvent({ name: "part_chosen", props: { category: "wheels", part: "enkei-rpf1" }, subject: device })
    await recordEvent({ name: "part_chosen", props: { category: "wrap", part: "3m-2080-g12" }, subject: crypto.randomUUID() })
    await recordEvent({ name: "vehicle_selected", props: { make: "Honda", model: "Civic", year: 2019, type: "car" }, subject: device })
    await recordEvent({ name: "sign_up", props: { method: "magic" }, subject: device })
    await recordEvent({ name: "sign_up", props: { method: "google" }, subject: crypto.randomUUID() })
    await recordEvent({ name: "plan_purchased", props: { plan: "driver", interval: "month" }, subject: device })
    const report = await insightsReport()
    expect(report.topCategories.find((row) => row.name === "wheels")).toEqual({ name: "wheels", events: 1 })
    expect(report.topParts.map((row) => row.name)).toEqual(expect.arrayContaining(["enkei-rpf1", "3m-2080-g12"]))
    expect(report.topVehicles[0]?.name).toContain("Honda")
    expect(report.funnel.map((step) => step.step)).toEqual(["Upload", "Render", "Buy click", "Quote"])
    const upload = report.funnel.find((step) => step.step === "Upload")
    expect(upload?.events).toBeGreaterThanOrEqual(1)
    expect(upload?.people).toBeGreaterThanOrEqual(1)
    expect(report.retailers.some((row) => row.name === "Tire Rack")).toBe(true)
    expect(report.conversion.signedUp).toBeGreaterThanOrEqual(2)
    expect(report.conversion.purchased).toBeGreaterThanOrEqual(1)
    expect(report.weeks.some((row) => row.category === "wheels")).toBe(true)
    const text = JSON.stringify(report)
    expect(text).not.toContain("@")
    expect(text).not.toContain("78701")
    expect(text).not.toContain("subject")
    expect(text).not.toContain("base64")
    const stored = await prisma.analyticsEvent.findFirst({ where: { name: "buy_link_clicked" } })
    expect(stored?.propsJson).not.toContain("email")
    expect(stored?.subject).toMatch(/^[a-f0-9]{64}$/)
  })

  it("sends PostHog only when a key is set, and omits person profiles", async () => {
    const calls: Array<{ url: string; body: string }> = []
    const original = global.fetch
    global.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(url), body: String(init?.body ?? "") })
      return new Response("{}", { status: 200 })
    }) as typeof fetch
    await recordEvent({ name: "paywall_viewed", props: { gate: "plan" }, subject: "device-a" })
    expect(calls).toHaveLength(0)
    process.env.POSTHOG_KEY = "phc_test"
    await recordEvent({ name: "paywall_viewed", props: { gate: "auth", email: "a@b.com" }, subject: "device-a" })
    global.fetch = original
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe("https://us.i.posthog.com/capture/")
    const payload = JSON.parse(calls[1 - 1].body) as { properties: Record<string, unknown>; distinct_id: string }
    expect(payload.properties.app).toBe("My Custom Ride")
    expect(payload.properties.gate).toBe("auth")
    expect(payload.properties.email).toBeUndefined()
    expect(payload.properties.$process_person_profile).toBe(false)
    expect(payload.distinct_id).not.toBe("device-a")
  })

  it("limits insights to the admin allowlist and paid events to opted-in accounts", async () => {
    delete process.env.ADMIN_EMAILS
    expect(isInsightsAdmin("mycustomrideapp@gmail.com")).toBe(true)
    expect(isInsightsAdmin("other@example.com")).toBe(false)
    process.env.ADMIN_EMAILS = "ada@example.com, bob@example.com"
    expect(isInsightsAdmin("Ada@example.com")).toBe(true)
    expect(isInsightsAdmin("nope@example.com")).toBe(false)
    expect(isInsightsAdmin(null)).toBe(false)
    const quiet = await prisma.user.create({ data: { email: `quiet-${crypto.randomUUID()}@example.com` } })
    await grantDemoPlan({ userId: quiet.id, planId: "pro", interval: "month" })
    expect(await prisma.analyticsEvent.count({ where: { name: "plan_purchased", propsJson: { contains: "pro" } } })).toBe(0)
    const opted = await prisma.user.create({ data: { email: `opted-${crypto.randomUUID()}@example.com`, analyticsOptIn: true } })
    await prisma.device.create({ data: { id: crypto.randomUUID(), userId: opted.id, analyticsOptIn: true } })
    await grantDemoPlan({ userId: opted.id, planId: "business", interval: "year" })
    expect(await trackOptedInUser(opted.id, "churn", { plan: "business", stage: "canceled", phone: "+1555" })).toEqual({ recorded: true })
    const churn = await prisma.analyticsEvent.findFirst({ where: { name: "churn" }, orderBy: { createdAt: "desc" } })
    expect(churn?.propsJson).toBe(JSON.stringify({ plan: "business", stage: "canceled" }))
  })

  it("redeems a referral without storing the phone", async () => {
    const referrer = await prisma.user.create({ data: { email: `ref-${crypto.randomUUID()}@example.com`, analyticsOptIn: true } })
    const code = await ensureReferralCode(referrer.id)
    if (!code) throw new Error("missing code")
    const deviceId = crypto.randomUUID()
    await prisma.device.create({ data: { id: deviceId, analyticsOptIn: true } })
    const friend = await prisma.user.create({
      data: {
        email: `pal-${crypto.randomUUID()}@example.com`,
        analyticsOptIn: true,
        phone: `+1555${String(2000000 + Math.floor(Math.random() * 7000000)).padStart(7, "0")}`,
        phoneVerifiedAt: new Date(),
      },
    })
    await attachReferral({ userId: friend.id, deviceId, token: `u:${code}`, created: true })
    await prisma.device.update({ where: { id: deviceId }, data: { userId: friend.id } })
    await prisma.upload.create({
      data: { deviceId, userId: friend.id, path: "mem", width: 640, height: 480, mime: "image/jpeg", kind: "exterior" },
    }).then((upload) =>
      prisma.render.create({
        data: {
          deviceId,
          userId: friend.id,
          uploadId: upload.id,
          category: "wheels",
          productId: "enkei-rpf1",
          label: "RPF1",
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
      }),
    )
    expect(await settleUserReferral(friend.id, deviceId)).toMatchObject({ status: "rewarded" })
    const redeemed = await prisma.analyticsEvent.findFirst({ where: { name: "referral_redeemed" }, orderBy: { createdAt: "desc" } })
    expect(redeemed?.propsJson).toBe("{}")
    expect(redeemed?.propsJson).not.toContain("1555")
  })
})
