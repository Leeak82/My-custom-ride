import fs from "fs"
import sharp from "sharp"
import { describe, expect, it } from "vitest"
import { validateCatalog, getProduct, normalizeOptions } from "@/lib/catalog"
import { buildEditPrompt } from "@/lib/prompt"
import { buildEditMask, openaiMaskPng } from "@/lib/mask"
import { coverage, detectEditMask } from "@/lib/segment"
import { assessQa } from "@/lib/qa"
import { geminiAspectRatio, geminiCostFromUsage } from "@/lib/ai/cost"
import { openaiEditSize, openaiUsageCostUsd, openaiUsageTokens, shouldRetryOpenAIWithoutMask } from "@/lib/ai/openai"
import { buildGeminiPayload, geminiEndpoint } from "@/lib/ai/gemini"
import { spokeLayout } from "@/lib/wheel-reference"
import { validateLead } from "@/lib/leads"
import { validateUploadMeta } from "@/lib/uploads"
import { affiliateLinks } from "@/lib/affiliates"
import { readJpegOrientation } from "@/lib/exif"
import { chooseProvider, readEnv } from "@/lib/ai/providers"
import { planHarness } from "@/lib/ai/harness"
import { compositeMasked } from "@/lib/images"
import { runEditPipeline } from "@/lib/ai/pipeline"
import { chargeForRender, creditSnapshot, grantDemoPlan, grantTopup, resetPeriod } from "@/lib/billing"
import { prisma } from "@/lib/db"
import { saveUpload, createRender } from "@/lib/render-job"
import { validateLead as leadAgain } from "@/lib/leads"

describe("catalog and prompts", () => {
  it("accepts the curated catalog", () => {
    expect(validateCatalog()).toEqual([])
  })

  it("keeps the car identity in the prompt and names the part", () => {
    const wheels = getProduct("rays-te37")!
    const prompt = buildEditPrompt({
      product: wheels,
      options: normalizeOptions(wheels, { finish: "Bronze", size: "18x9.5" }),
      masked: true,
    })
    expect(prompt).toContain("exact vehicle identity")
    expect(prompt).toContain("Volk Racing TE37")
    expect(prompt).toContain("Bronze")
    expect(prompt).toContain("Do not change paint")
    expect(prompt).toContain("fully transparent")
    const retry = buildEditPrompt({
      product: wheels,
      options: normalizeOptions(wheels, { finish: "Bronze", size: "18x9.5" }),
      reference: true,
      leak: true,
    })
    expect(retry).toContain("reference image")
    expect(retry).toContain("leaked outside")

    const wrap = getProduct("3m-2080-g12")!
    const wrapPrompt = buildEditPrompt({ product: wrap, options: {} })
    expect(wrapPrompt).toContain("2080")
    expect(wrapPrompt).toContain("G12")
    expect(wrapPrompt).toContain("exterior paint")
    expect(wrapPrompt).toContain("mirror caps")
    expect(wrapPrompt).toContain("character for character")

    const drop = getProduct("eibach-pro-kit")!
    expect(buildEditPrompt({ product: drop, options: {} })).toContain("finger-width")
    const covers = getProduct("coverking-black")!
    expect(buildEditPrompt({ product: covers, options: {} })).toContain("re-cover the existing seats")
  })
})

describe("masks", () => {
  it("keeps the geometric wheel fallback off the sky and open in the lower band", async () => {
    const mask = buildEditMask(120, 100, "wheels")
    expect(mask.edit[0]).toBe(0)
    const lower = mask.edit[80 * 120 + 60]
    expect(lower).toBe(255)
    const png = await openaiMaskPng(mask)
    const { data } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    expect(data[3]).toBe(255)
    expect(data[(80 * 120 + 60) * 4 + 3]).toBe(0)
  })

  it("follows the tires and leaves an open door out of the paint", async () => {
    const image = await carFixture()
    const wheels = await detectEditMask(image, 320, 240, "wheels")
    expect(wheels.edit[4 * 320 + 4]).toBe(0)
    expect(wheels.edit[188 * 320 + 78]).toBeGreaterThan(200)
    expect(wheels.edit[176 * 320 + 248]).toBeGreaterThan(200)
    expect(wheels.edit[190 * 320 + 160]).toBe(0)

    const wrap = await detectEditMask(image, 320, 240, "wrap")
    expect(wrap.edit[4 * 320 + 4]).toBeLessThan(30)
    expect(wrap.edit[110 * 320 + 180]).toBeLessThan(40)
    expect(wrap.edit[160 * 320 + 50]).toBeGreaterThan(180)
    expect(wrap.edit[188 * 320 + 78]).toBeLessThan(40)

    const glass = await detectEditMask(image, 320, 240, "glass")
    expect(glass.edit[100 * 320 + 100]).toBeGreaterThan(180)
    expect(glass.edit[160 * 320 + 50]).toBeLessThan(40)
    expect(coverage(glass.edit)).toBeLessThan(0.2)
    expect(coverage(wheels.edit)).toBeLessThan(0.12)
  })

  it("keeps the open Ram cabin and the ground out of a wrap", async () => {
    const image = fs.readFileSync("evals/photos/ram-side.jpg")
    const meta = await sharp(image).metadata()
    const w = meta.width!
    const h = meta.height!
    const wrap = await detectEditMask(image, w, h, "wrap")
    const wheels = await detectEditMask(image, w, h, "wheels")
    expect(coverage(wheels.edit)).toBeGreaterThan(0.03)
    expect(coverage(wheels.edit)).toBeLessThan(0.12)
    expect(wheels.edit[2 * w + 2]).toBe(0)
    expect(wrap.edit[(h - 4) * w + Math.floor(w / 2)]).toBeLessThan(40)
    const raw = await sharp(image).removeAlpha().raw().toBuffer()
    let dark = 0
    let darkOn = 0
    for (let y = Math.floor(h * 0.28); y < Math.floor(h * 0.52); y++) {
      for (let x = Math.floor(w * 0.4); x < Math.floor(w * 0.68); x++) {
        const index = y * w + x
        const luma = 0.2126 * raw[index * 3] + 0.7152 * raw[index * 3 + 1] + 0.0722 * raw[index * 3 + 2]
        if (luma > 45) continue
        dark += 1
        if (wrap.edit[index] >= 128) darkOn += 1
      }
    }
    expect(dark).toBeGreaterThan(200)
    expect(darkOn / dark).toBeLessThan(0.08)
  })
})

describe("qa and leads", () => {
  it("retries when the edit barely changes the masked area", () => {
    expect(assessQa({ inside: 1, outside: 0 }).ok).toBe(false)
    expect(assessQa({ inside: 12, outside: 3 }).ok).toBe(true)
    const leak = assessQa({ inside: 12, outside: 40 })
    expect(leak.ok).toBe(false)
    if (!leak.ok) expect(leak.reason).toBe("identity_leak")
  })

  it("requires a zip and a way to reply", () => {
    expect(validateLead({ name: "A", zip: "78704", car: "Civic", renderId: "1" }).ok).toBe(false)
    const ok = leadAgain({
      name: "Ada",
      email: "ada@example.com",
      zip: "78704",
      car: "2019 Civic",
      renderId: "render_1",
      mods: [{ label: "Volk TE37", option: "Bronze" }],
    })
    expect(ok.ok).toBe(true)
    if (ok.ok) expect(ok.data.mods).toHaveLength(1)
  })

  it("rejects oversized and odd file types", () => {
    expect(validateUploadMeta({ size: 13 * 1024 * 1024, mime: "image/jpeg" }).ok).toBe(false)
    expect(validateUploadMeta({ size: 1000, mime: "image/gif" }).ok).toBe(false)
    expect(validateUploadMeta({ size: 1000, mime: "image/heic" }).ok).toBe(true)
  })
})

describe("affiliates and providers", () => {
  it("builds plain retailer urls until a network key is set", () => {
    const previous = process.env.SOVRN_COMMERCE_KEY
    const impact = process.env.IMPACT_CARID_BASE
    delete process.env.SOVRN_COMMERCE_KEY
    delete process.env.IMPACT_CARID_BASE
    const links = affiliateLinks(getProduct("enkei-rpf1")!)
    const carid = links.find((link) => link.retailer === "CARiD")
    expect(carid?.href).toContain("https://www.carid.com/search.html?q=")
    expect(carid?.href).not.toContain("AID=")
    expect(carid?.href).not.toContain("CARMODZ_")
    expect(carid?.href).not.toContain("viglink.com")
    expect(links.every((link) => link.placeholder === false)).toBe(true)
    if (previous === undefined) delete process.env.SOVRN_COMMERCE_KEY
    else process.env.SOVRN_COMMERCE_KEY = previous
    if (impact === undefined) delete process.env.IMPACT_CARID_BASE
    else process.env.IMPACT_CARID_BASE = impact
  })

  it("picks gpt-image-2.5-sunburst when an OpenAI key is present", () => {
    const previous = process.env.OPENAI_API_KEY
    const model = process.env.OPENAI_IMAGE_MODEL
    const provider = process.env.IMAGE_PROVIDER
    delete process.env.OPENAI_IMAGE_MODEL
    process.env.IMAGE_PROVIDER = "auto"
    process.env.OPENAI_API_KEY = "sk-test"
    expect(chooseProvider().model).toBe("gpt-image-2.5-sunburst")
    process.env.OPENAI_IMAGE_MODEL = "gpt-image-2"
    expect(chooseProvider().model).toBe("gpt-image-2")
    if (model === undefined) delete process.env.OPENAI_IMAGE_MODEL
    else process.env.OPENAI_IMAGE_MODEL = model
    process.env.IMAGE_PROVIDER = "demo"
    expect(chooseProvider().id).toBe("demo")
    const fal = process.env.FAL_KEY
    const replicate = process.env.REPLICATE_API_TOKEN
    const gemini = process.env.GEMINI_API_KEY
    const google = process.env.GOOGLE_API_KEY
    delete process.env.FAL_KEY
    delete process.env.REPLICATE_API_TOKEN
    delete process.env.GEMINI_API_KEY
    delete process.env.GOOGLE_API_KEY
    process.env.OPENAI_API_KEY = '  "sk-test"  '
    process.env.IMAGE_PROVIDER = ' "auto" '
    expect(readEnv("OPENAI_API_KEY")).toBe("sk-test")
    expect(chooseProvider()).toMatchObject({ id: "openai", demo: false })
    process.env.OPENAI_API_KEY = '""'
    expect(chooseProvider().id).toBe("demo")
    process.env.OPENAI_API_KEY = "   "
    expect(chooseProvider().id).toBe("demo")
    if (fal === undefined) delete process.env.FAL_KEY
    else process.env.FAL_KEY = fal
    if (replicate === undefined) delete process.env.REPLICATE_API_TOKEN
    else process.env.REPLICATE_API_TOKEN = replicate
    if (gemini === undefined) delete process.env.GEMINI_API_KEY
    else process.env.GEMINI_API_KEY = gemini
    if (google === undefined) delete process.env.GOOGLE_API_KEY
    else process.env.GOOGLE_API_KEY = google
    if (previous === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = previous
    if (provider === undefined) delete process.env.IMAGE_PROVIDER
    else process.env.IMAGE_PROVIDER = provider
  })

  it("plans the same product across providers", () => {
    const plan = planHarness({
      photoDir: "evals/photos",
      providers: ["demo"],
      productId: "rays-te37",
    })
    expect(plan.photos.length).toBeGreaterThan(0)
    expect(plan.providers.map((item) => item.id)).toEqual(["demo"])
    expect(plan.productId).toBe("rays-te37")
  })
})

describe("gemini request", () => {
  it("keeps the key out of the URL and matches the photo aspect", () => {
    expect(geminiEndpoint()).not.toContain("key=")
    expect(geminiAspectRatio(640, 480)).toBe("4:3")
    expect(geminiAspectRatio(1080, 1920)).toBe("9:16")
    expect(geminiAspectRatio(800, 800)).toBe("1:1")
    const payload = buildGeminiPayload({
      image: Buffer.from("car"),
      width: 1600,
      height: 900,
      prompt: "change the wheels",
      referenceImage: Buffer.from("wheel"),
    })
    expect(payload.generationConfig.imageConfig.aspectRatio).toBe("16:9")
    expect(payload.generationConfig.imageConfig.imageSize).toBe("1K")
    expect(payload.contents[0].parts).toHaveLength(4)
    const priced = geminiCostFromUsage({
      promptTokenCount: 1000,
      candidatesTokensDetails: [{ modality: "IMAGE", tokenCount: 1290 }],
    })
    expect(priced.usd).toBeGreaterThan(0.06)
    expect(priced.usd).toBeLessThan(0.09)
    expect(geminiCostFromUsage(null).usd).toBeNull()
    expect(openaiEditSize(640, 480)).toBe("1536x1152")
    expect(openaiEditSize(640, 480).split("x").every((edge) => Number(edge) % 16 === 0)).toBe(true)
    expect(openaiUsageCostUsd({ input_tokens_details: { text_tokens: 1000, image_tokens: 2000 }, output_tokens: 4000 })).toBeCloseTo(0.141, 3)
    expect(openaiUsageTokens({ input_tokens: 3000, input_tokens_details: { text_tokens: 1000, image_tokens: 2000 }, output_tokens: 400, output_tokens_details: { image_tokens: 400 } })).toMatchObject({
      inputTokens: 3000,
      textTokens: 1000,
      imageTokens: 2000,
      outputTokens: 400,
      outputImageTokens: 400,
    })
    expect(shouldRetryOpenAIWithoutMask(new Error("insufficient_quota billing"), true)).toBe(false)
    expect(shouldRetryOpenAIWithoutMask(new Error("mask was rejected"), true)).toBe(true)
    expect(shouldRetryOpenAIWithoutMask(new Error("mask was rejected"), false)).toBe(false)
  })

  it("reads spoke count from the catalog description", () => {
    expect(spokeLayout("six thin straight spokes, deep concave forged face")).toEqual({
      spokes: 6,
      style: "straight",
    })
    expect(spokeLayout("six split twin spokes, flat track face, open barrel").style).toBe("split")
    expect(spokeLayout("fine cross-mesh center, polished outer lip").style).toBe("mesh")
  })
})

describe("exif", () => {
  it("returns 1 when a jpeg has no orientation tag", async () => {
    const jpeg = await sharp({
      create: { width: 16, height: 16, channels: 3, background: { r: 20, g: 20, b: 20 } },
    })
      .jpeg()
      .toBuffer()
    expect(readJpegOrientation(jpeg)).toBe(1)
  })
})

describe("demo pipeline", () => {
  it("changes the masked body and keeps the protected corner", async () => {
    const image = await sharp({
      create: { width: 640, height: 480, channels: 3, background: { r: 180, g: 180, b: 180 } },
    })
      .jpeg()
      .toBuffer()
    const product = getProduct("3m-2080-g13")!
    const result = await runEditPipeline({
      image,
      product,
      options: {},
      watermark: true,
      provider: "demo",
    })
    expect(result.demo).toBe(true)
    expect(result.costUsd).toBe(0)
    expect(result.raw.length).toBeGreaterThan(100)
    expect(result.qa.inside).toBeGreaterThan(4)
    const before = await sharp(image).raw().toBuffer()
    const after = await sharp(result.clean).raw().toBuffer()
    const corner = Math.abs(before[0] - after[0]) + Math.abs(before[1] - after[1]) + Math.abs(before[2] - after[2])
    expect(corner).toBeLessThan(20)
    const centerIndex = (240 * 640 + 320) * 3
    const center =
      Math.abs(before[centerIndex] - after[centerIndex]) +
      Math.abs(before[centerIndex + 1] - after[centerIndex + 1])
    expect(center).toBeGreaterThan(20)
    const mask = buildEditMask(result.width, result.height, "wrap")
    const composited = await compositeMasked(image, result.clean, mask)
    expect(composited.length).toBeGreaterThan(100)
  })
})

async function carFixture() {
  const w = 320
  const h = 240
  const data = Buffer.alloc(w * h * 3)
  const set = (x: number, y: number, r: number, g: number, b: number) => {
    const i = (y * w + x) * 3
    data[i] = r
    data[i + 1] = g
    data[i + 2] = b
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) set(x, y, 120, 170, 220)
  }
  for (let y = 68; y < 200; y++) {
    for (let x = 36; x < 290; x++) set(x, y, 186, 188, 190)
  }
  for (let y = 82; y < 118; y++) {
    for (let x = 70; x < 140; x++) set(x, y, 206, 224, 236)
  }
  for (let y = 88; y < 140; y++) {
    for (let x = 150; x < 220; x++) set(x, y, 18, 18, 20)
  }
  const disc = (cx: number, cy: number, radius: number) => {
    for (let y = cy - radius; y <= cy + radius; y++) {
      for (let x = cx - radius; x <= cx + radius; x++) {
        if ((x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2) set(x, y, 12, 12, 12)
      }
    }
  }
  disc(78, 188, 26)
  disc(248, 176, 26)
  return sharp(data, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 95 }).toBuffer()
}

describe("credits ledger", () => {
  it("gives four total intro renders, then a plan and a one-time top-up", async () => {
    const deviceId = crypto.randomUUID()
    await prisma.device.create({ data: { id: deviceId } })
    const user = await prisma.user.create({ data: { email: `ada-${deviceId}@example.com` } })
    const unsigned = await chargeForRender({ deviceId, userId: null, demo: true })
    expect(unsigned).toEqual({ source: "none", code: "auth_required" })
    for (let i = 0; i < 4; i++) {
      const charge = await chargeForRender({ deviceId, userId: user.id, demo: true })
      expect(charge.source).toBe("intro")
      if (charge.source === "intro") {
        expect(charge.watermark).toBe(false)
        expect(charge.variants).toBe(2)
        expect(charge.logo).toBe(true)
      }
    }
    const blocked = await chargeForRender({ deviceId, userId: user.id, demo: true })
    expect(blocked).toEqual({ source: "none", code: "payment_required" })
    const plan = await grantDemoPlan({ userId: user.id, planId: "driver", interval: "month" })
    expect(plan.ok).toBe(true)
    const driver = await chargeForRender({ deviceId, userId: user.id, demo: true })
    expect(driver.source).toBe("plan")
    if (driver.source === "plan") {
      expect(driver.variants).toBe(1)
      expect(driver.logo).toBe(false)
      expect(driver.hd).toBe(false)
    }
    const snap = await creditSnapshot(deviceId, user.id)
    expect(snap.planRemaining).toBe(99)
    const eventId = `checkout:cs_${deviceId}`
    const first = await grantTopup({ userId: user.id, stripeEventId: eventId, amountCents: 499 })
    const second = await grantTopup({ userId: user.id, stripeEventId: eventId, amountCents: 499 })
    expect(first.ok && first.granted).toBe(true)
    expect(second.ok && second.granted).toBe(false)
    const refreshed = await prisma.user.findUnique({ where: { id: user.id } })
    expect(refreshed?.topupRemaining).toBe(25)
    await prisma.subscription.update({ where: { userId: user.id }, data: { rendersUsed: 100 } })
    const extra = await chargeForRender({ deviceId, userId: user.id, demo: true })
    expect(extra.source).toBe("topup")
    if (extra.source === "topup") expect(extra.variants).toBe(1)
    const sub = await prisma.subscription.findUnique({ where: { userId: user.id } })
    const start = new Date("2026-01-01T00:00:00Z")
    const end = new Date("2026-02-01T00:00:00Z")
    await prisma.subscription.update({
      where: { id: sub!.id },
      data: { stripeSubscriptionId: `sub_${deviceId}`, rendersUsed: 10, currentPeriodStart: start, currentPeriodEnd: end },
    })
    const rolled = await resetPeriod({
      stripeEventId: `in_${deviceId}`,
      stripeSubscriptionId: `sub_${deviceId}`,
      periodStart: new Date("2026-02-01T00:00:00Z"),
      periodEnd: new Date("2026-03-01T00:00:00Z"),
    })
    expect(rolled.reset).toBe(true)
    const again = await resetPeriod({
      stripeEventId: `in_${deviceId}`,
      stripeSubscriptionId: `sub_${deviceId}`,
      periodStart: new Date("2026-03-01T00:00:00Z"),
      periodEnd: new Date("2026-04-01T00:00:00Z"),
    })
    expect(again.granted).toBe(false)
    const after = await prisma.subscription.findUnique({ where: { userId: user.id } })
    expect(after?.rendersUsed).toBe(0)
  })

  it("renders in demo mode and stores a lead", async () => {
    const deviceId = crypto.randomUUID()
    await prisma.device.create({ data: { id: deviceId } })
    const image = await sharp({
      create: { width: 640, height: 480, channels: 3, background: { r: 90, g: 110, b: 130 } },
    })
      .jpeg()
      .toBuffer()
    const user = await prisma.user.create({ data: { email: `render-${deviceId}@example.com` } })
    const upload = await saveUpload({
      deviceId,
      userId: user.id,
      bytes: image,
      mime: "image/jpeg",
      kind: "exterior",
      ip: `test-${deviceId}`,
    })
    await expect(
      createRender({
        deviceId,
        userId: null,
        uploadId: upload.id,
        productId: "enkei-rpf1",
        options: { finish: "Gold", size: "17x9" },
        ip: `anon-${deviceId}`,
      }),
    ).rejects.toMatchObject({ status: 401, code: "auth_required" })
    const result = await createRender({
      deviceId,
      userId: user.id,
      uploadId: upload.id,
      productId: "enkei-rpf1",
      options: { finish: "Gold", size: "17x9" },
      ip: `test-render-${deviceId}`,
    })
    expect(result.render.demo).toBe(true)
    expect(result.render.watermarked).toBe(false)
    expect(result.variants).toHaveLength(2)
    expect(result.variants[0].id).not.toBe(result.variants[1].id)
    const storedVariants = await prisma.render.findMany({
      where: { id: { in: result.variants.map((item) => item.id) } },
    })
    expect(storedVariants.find((row) => row.id === result.variants[0].id)?.variantOfId).toBeNull()
    expect(storedVariants.find((row) => row.id === result.variants[1].id)?.variantOfId).toBe(result.variants[0].id)
    expect(fs.existsSync(result.render.imageUrl)).toBe(false)
    const credits = await creditSnapshot(deviceId, user.id)
    expect(credits.introRemaining).toBe(4)
    const lead = validateLead({
      name: "North",
      phone: "512-555-0199",
      zip: "78704",
      car: "2016 FR-S",
      renderId: result.render.id,
      mods: [{ productId: "enkei-rpf1", label: result.render.label, option: result.render.optionLabel }],
    })
    expect(lead.ok).toBe(true)
    if (!lead.ok) return
    await prisma.lead.create({
      data: {
        name: lead.data.name,
        email: lead.data.email,
        phone: lead.data.phone,
        zip: lead.data.zip,
        car: lead.data.car,
        renderId: result.render.id,
        modsJson: JSON.stringify(lead.data.mods),
      },
    })
    expect(await prisma.lead.count({ where: { renderId: result.render.id } })).toBe(1)
  })
})

