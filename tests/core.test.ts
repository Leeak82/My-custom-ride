import fs from "fs"
import sharp from "sharp"
import { describe, expect, it } from "vitest"
import { validateCatalog, getProduct, normalizeOptions } from "@/lib/catalog"
import { buildEditPrompt } from "@/lib/prompt"
import { buildEditMask, openaiMaskPng } from "@/lib/mask"
import { assessQa } from "@/lib/qa"
import { validateLead } from "@/lib/leads"
import { validateUploadMeta } from "@/lib/uploads"
import { affiliateLinks } from "@/lib/affiliates"
import { readJpegOrientation } from "@/lib/exif"
import { chooseProvider } from "@/lib/ai/providers"
import { planHarness } from "@/lib/ai/harness"
import { compositeMasked } from "@/lib/images"
import { runEditPipeline } from "@/lib/ai/pipeline"
import { chargeForRender, grantPack, paidBalance } from "@/lib/billing"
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

    const wrap = getProduct("3m-2080-g12")!
    const wrapPrompt = buildEditPrompt({ product: wrap, options: {} })
    expect(wrapPrompt).toContain("2080")
    expect(wrapPrompt).toContain("G12")
    expect(wrapPrompt).toContain("exterior paint")
  })
})

describe("masks", () => {
  it("protects the sky on a wheel edit and opens the lower band", async () => {
    const mask = buildEditMask(120, 100, "wheels")
    expect(mask.edit[0]).toBe(0)
    const lower = mask.edit[80 * 120 + 60]
    expect(lower).toBe(255)
    const png = await openaiMaskPng(mask)
    const { data } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    expect(data[3]).toBe(255)
    expect(data[(80 * 120 + 60) * 4 + 3]).toBe(0)
  })
})

describe("qa and leads", () => {
  it("retries when the edit barely changes the masked area", () => {
    expect(assessQa({ inside: 1, outside: 0 }).ok).toBe(false)
    expect(assessQa({ inside: 12, outside: 40 }).ok).toBe(true)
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
  it("builds placeholder affiliate urls", () => {
    const links = affiliateLinks(getProduct("enkei-rpf1")!)
    expect(links.some((link) => link.href.includes("STILLFRAME_CARID_PLACEHOLDER"))).toBe(true)
    expect(links.every((link) => link.placeholder)).toBe(true)
  })

  it("picks gpt-image-2 when an OpenAI key is present", () => {
    const previous = process.env.OPENAI_API_KEY
    const provider = process.env.IMAGE_PROVIDER
    process.env.IMAGE_PROVIDER = "auto"
    process.env.OPENAI_API_KEY = "sk-test"
    expect(chooseProvider().model).toBe("gpt-image-2")
    process.env.IMAGE_PROVIDER = "demo"
    expect(chooseProvider().id).toBe("demo")
    process.env.OPENAI_API_KEY = previous
    process.env.IMAGE_PROVIDER = provider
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

describe("credits ledger", () => {
  it("gives three free renders, then a pack, once", async () => {
    const deviceId = crypto.randomUUID()
    await prisma.device.create({ data: { id: deviceId } })
    const user = await prisma.user.create({ data: { email: `ada-${deviceId}@example.com` } })
    for (let i = 0; i < 3; i++) {
      const charge = await chargeForRender({ deviceId, userId: user.id, demo: true })
      expect(charge.source).toBe("free")
    }
    const blocked = await chargeForRender({ deviceId, userId: user.id, demo: true })
    expect(blocked.source).toBe("none")
    const first = await grantPack({ userId: user.id, packId: "pack_25", stripeEventId: `checkout:cs_${deviceId}`, amountCents: 499 })
    const second = await grantPack({ userId: user.id, packId: "pack_25", stripeEventId: `checkout:cs_${deviceId}`, amountCents: 499 })
    expect(first.ok && first.granted).toBe(true)
    expect(second.ok && second.granted).toBe(false)
    expect(await paidBalance(user.id)).toBe(25)
    const paid = await chargeForRender({ deviceId, userId: user.id, demo: true })
    expect(paid.source).toBe("paid")
    if (paid.source === "paid") expect(paid.watermark).toBe(false)
    expect(await paidBalance(user.id)).toBe(24)
  })

  it("renders in demo mode and stores a lead", async () => {
    const deviceId = crypto.randomUUID()
    await prisma.device.create({ data: { id: deviceId } })
    const image = await sharp({
      create: { width: 640, height: 480, channels: 3, background: { r: 90, g: 110, b: 130 } },
    })
      .jpeg()
      .toBuffer()
    const upload = await saveUpload({
      deviceId,
      userId: null,
      bytes: image,
      mime: "image/jpeg",
      kind: "exterior",
      ip: `test-${deviceId}`,
    })
    const result = await createRender({
      deviceId,
      userId: null,
      uploadId: upload.id,
      productId: "enkei-rpf1",
      options: { finish: "Gold", size: "17x9" },
      ip: `test-render-${deviceId}`,
    })
    expect(result.render.demo).toBe(true)
    expect(result.render.watermarked).toBe(true)
    expect(fs.existsSync(result.render.imageUrl)).toBe(false)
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
