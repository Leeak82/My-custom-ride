import fs from "fs"
import sharp from "sharp"
import { describe, expect, it } from "vitest"
import { buildEditPrompt } from "@/lib/prompt"
import { getProduct, productMatchesVehicle } from "@/lib/catalog"
import { proofPdf } from "@/lib/proof-pdf"
import { doorPanelQuad, rasterizeLogo, stampLogo } from "@/lib/logo-stamp"
import { prisma } from "@/lib/db"
import { createRender, saveUpload, JobError } from "@/lib/render-job"
import { grantDemoPlan } from "@/lib/billing"
import { PLANS } from "@/lib/plans"

describe("paint, decals, and fleet proofs", () => {
  it("prices annual at ten times monthly", () => {
    for (const plan of Object.values(PLANS)) {
      expect(plan.annualCents).toBe(plan.monthlyCents * 10)
    }
  })

  it("keeps reflections in a respray prompt and the typed decal text", () => {
    const paint = buildEditPrompt({
      product: getProduct("paint-nardo")!,
      options: { finish: "matte", hex: "#6B6E70" },
    })
    expect(paint.toLowerCase()).toContain("reflection")
    expect(paint.toLowerCase()).toContain("lighting")
    expect(paint.toLowerCase()).not.toContain("wrap film")
    expect(paint).toContain("LY7C")
    const decal = buildEditPrompt({
      product: getProduct("decal-numbers")!,
      options: { hex: "#F4F1EA", text: "27" },
    })
    expect(decal).toContain("27")
    const fleet = buildEditPrompt({
      product: getProduct("fleet-doors")!,
      options: { placement: "doors", company: "Northline" },
      logoReference: true,
    })
    expect(fleet.toLowerCase()).toContain("do not draw a logo")
    expect(productMatchesVehicle(getProduct("paint-nardo")!, { class: "motorcycle", make: "Yamaha", model: "MT-07" })).toBe(true)
    expect(productMatchesVehicle(getProduct("paint-nardo")!, { make: "Honda", model: "Civic", year: 2018 })).toBe(true)
  })

  it("builds a PDF that contains the JPEG", async () => {
    const jpeg = await sharp({
      create: { width: 32, height: 24, channels: 3, background: { r: 200, g: 20, b: 20 } },
    })
      .jpeg()
      .toBuffer()
    const pdf = proofPdf({ jpeg, width: 32, height: 24, title: "Door logos", lines: ["Placement: doors"] })
    expect(pdf.subarray(0, 8).toString()).toBe("%PDF-1.4")
    expect(pdf.includes(jpeg.subarray(0, 12))).toBe(true)
  })

  it("rasterizes an SVG and stamps it on the door without touching a far corner", async () => {
    const svg = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="#ff0000"/></svg>`,
    )
    const png = await rasterizeLogo(svg, "image/svg+xml")
    expect(png[0]).toBe(0x89)
    const base = await sharp({
      create: { width: 400, height: 300, channels: 3, background: { r: 180, g: 180, b: 180 } },
    })
      .jpeg()
      .toBuffer()
    const stamped = await stampLogo(base, { logo: png, placement: "doors", lines: ["Northline", "512-555-0100"] })
    const before = await sharp(base).raw().toBuffer()
    const after = await sharp(stamped).raw().toBuffer()
    expect(Math.abs(before[0] - after[0])).toBeLessThan(8)
    const quad = await doorPanelQuad(base, 400, 300)
    const minX = Math.round(Math.min(...quad.map((point) => point[0])) * 400)
    const maxX = Math.round(Math.max(...quad.map((point) => point[0])) * 400)
    const minY = Math.round(Math.min(...quad.map((point) => point[1])) * 300)
    const maxY = Math.round(Math.max(...quad.map((point) => point[1])) * 300)
    let changed = 0
    const width = 400
    for (let y = minY; y < maxY; y++) {
      for (let x = minX; x < maxX; x++) {
        const i = (y * width + x) * 3
        if (before[i] !== after[i]) changed += 1
      }
    }
    expect(changed).toBeGreaterThan(20)
  })

  it("blocks a Driver plan from fleet logos and stamps one during the intro renders", async () => {
    const deviceId = crypto.randomUUID()
    await prisma.device.create({ data: { id: deviceId } })
    const user = await prisma.user.create({ data: { email: `fleet-${deviceId}@example.com`, introUsed: 5 } })
    const image = await sharp({
      create: { width: 640, height: 480, channels: 3, background: { r: 160, g: 160, b: 160 } },
    })
      .jpeg()
      .toBuffer()
    const upload = await saveUpload({
      deviceId,
      userId: user.id,
      bytes: image,
      mime: "image/jpeg",
      kind: "exterior",
      ip: `fleet-${deviceId}`,
    })
    await grantDemoPlan({ userId: user.id, planId: "driver", interval: "month" })
    await expect(
      createRender({
        deviceId,
        userId: user.id,
        uploadId: upload.id,
        productId: "fleet-doors",
        ip: `fleet-block-${deviceId}`,
      }),
    ).rejects.toBeInstanceOf(JobError)
    try {
      await createRender({
        deviceId,
        userId: user.id,
        uploadId: upload.id,
        productId: "fleet-doors",
        ip: `fleet-block-2-${deviceId}`,
      })
    } catch (error) {
      expect(error).toMatchObject({ status: 403, code: "plan_required" })
    }
    await prisma.user.update({ where: { id: user.id }, data: { introUsed: 0 } })
    const svg = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#cc2200"/></svg>`,
    )
    const png = await rasterizeLogo(svg, "image/svg+xml")
    const logo = await prisma.logoAsset.create({
      data: { deviceId, userId: user.id, path: "pending", mime: "image/png", width: 64, height: 64 },
    })
    const path = `/tmp/car-modz-logo-${logo.id}.png`
    fs.writeFileSync(path, png)
    await prisma.logoAsset.update({ where: { id: logo.id }, data: { path } })
    const result = await createRender({
      deviceId,
      userId: user.id,
      uploadId: upload.id,
      productId: "fleet-doors",
      options: { company: "Northline", phone: "512-555-0100", website: "northline.example", logoId: logo.id },
      ip: `fleet-ok-${deviceId}`,
    })
    expect(result.variants).toHaveLength(2)
    expect(result.render.watermarked).toBe(false)
    const row = await prisma.render.findUnique({ where: { id: result.render.id } })
    const clean = await sharp(row!.imagePath).raw().toBuffer({ resolveWithObject: true })
    const original = await sharp(upload.path).resize(clean.info.width, clean.info.height, { fit: "fill" }).raw().toBuffer()
    expect(Math.abs(original[0] - clean.data[0])).toBeLessThan(12)
    const width = clean.info.width
    const height = clean.info.height
    const quad = await doorPanelQuad(fs.readFileSync(upload.path), width, height)
    const x0 = Math.round(Math.min(...quad.map((point) => point[0])) * width)
    const x1 = Math.round(Math.max(...quad.map((point) => point[0])) * width)
    const y0 = Math.round(Math.min(...quad.map((point) => point[1])) * height)
    const y1 = Math.round(Math.max(...quad.map((point) => point[1])) * height)
    let changed = 0
    for (let y = y0; y < y1; y += 2) {
      for (let x = x0; x < x1; x += 2) {
        const i = (y * width + x) * clean.info.channels
        if (Math.abs(clean.data[i] - original[i]) > 12) changed += 1
      }
    }
    expect(changed).toBeGreaterThan(10)
  })
})
