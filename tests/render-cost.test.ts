import fs from "fs"
import { describe, expect, it } from "vitest"
import sharp from "sharp"
import { prisma } from "@/lib/db"
import { freeRenderCostComparison } from "@/lib/ai/cost"
import { openaiEditSize, openaiModel } from "@/lib/ai/openai"
import { buildGeminiPayload } from "@/lib/ai/gemini"
import { getProduct, normalizeOptions } from "@/lib/catalog"
import { PHONE_EDGE, renderOutput } from "@/lib/plans"
import { uploadPath } from "@/lib/paths"
import { photoHash, renderCacheKey } from "@/lib/render-cache"
import { createRender, saveUpload } from "@/lib/render-job"
import { creditSnapshot } from "@/lib/billing"

describe("render cost", () => {
  it("keeps the model and prices a phone render below the old high frame", () => {
    const cost = freeRenderCostComparison()
    expect(cost.model).toBe("gpt-image-2.5-sunburst")
    expect(openaiModel()).toBe("gpt-image-2.5-sunburst")
    expect(cost.after.quality).toBe("medium")
    expect(cost.after.longEdge).toBe(1024)
    expect(cost.before.quality).toBe("high")
    expect(cost.before.longEdge).toBe(1536)
    expect(cost.after.outputExampleUsd).toBeLessThan(cost.before.outputExampleUsd)
    expect(cost.outputRatio).toBeGreaterThan(3)
    expect(renderOutput(false)).toMatchObject({ tier: "phone", quality: "medium", longEdge: PHONE_EDGE, geminiSize: "1K" })
    expect(renderOutput(true)).toMatchObject({ tier: "hd", quality: "high", longEdge: 1536, geminiSize: "2K" })
    expect(PHONE_EDGE).toBeGreaterThanOrEqual(390 * 2)
    const phoneFrame = openaiEditSize(1600, 900, PHONE_EDGE)
    const [phoneW, phoneH] = phoneFrame.split("x").map(Number)
    expect(phoneW % 16).toBe(0)
    expect(phoneH % 16).toBe(0)
    expect(phoneW * phoneH).toBeGreaterThanOrEqual(655_360)
    expect(phoneW / phoneH).toBeGreaterThan(1.7)
    expect(phoneW / phoneH).toBeLessThan(1.85)
    const payload = buildGeminiPayload({
      image: Buffer.from("car"),
      width: 1024,
      height: 768,
      prompt: "wheels",
      imageSize: "2K",
    })
    expect(payload.generationConfig.imageConfig.imageSize).toBe("2K")
  })

  it("returns a saved image for the same photo and mods without another provider call while spending a render credit", async () => {
    const deviceId = crypto.randomUUID()
    await prisma.device.create({ data: { id: deviceId } })
    const user = await prisma.user.create({ data: { email: `cache-${deviceId}@example.com` } })
    const image = await sharp({
      create: { width: 1280, height: 720, channels: 3, background: { r: 40, g: 80, b: 120 } },
    })
      .jpeg()
      .toBuffer()
    const upload = await saveUpload({
      deviceId,
      userId: user.id,
      bytes: image,
      mime: "image/jpeg",
      kind: "exterior",
      ip: `cache-${deviceId}`,
    })
    const input = {
      deviceId,
      userId: user.id,
      uploadId: upload.id,
      productId: "enkei-rpf1",
      options: { finish: "Gold", size: "17x9" },
      vehicle: { year: 2024, make: "Yamaha", model: "MT-07", trim: "" },
      ip: `cache-ip-${deviceId}`,
    }
    const first = await createRender(input)
    const again = await createRender(input)
    const credits = await creditSnapshot(deviceId, user.id)
    expect(first.variants.length).toBe(2)
    expect(again.variants).toHaveLength(1)
    expect(again.render.id).not.toBe(first.render.id)
    expect(credits.introRemaining).toBe(2)
    const stored = await prisma.render.findUnique({ where: { id: again.render.id } })
    expect(stored?.costUsd).toBe(0)
    expect(stored?.entitlement).toBe("intro")
    expect(stored?.outputTier).toBe("phone")
    const options = normalizeOptions(getProduct(input.productId)!, input.options)
    const key = renderCacheKey({
      photoHash: photoHash(fs.readFileSync(uploadPath(upload.id))),
      vehicle: input.vehicle,
      productId: input.productId,
      options,
      tier: "phone",
      photoKind: "exterior",
    })
    const other = renderCacheKey({
      photoHash: photoHash(fs.readFileSync(uploadPath(upload.id))),
      vehicle: input.vehicle,
      productId: "rays-te37",
      options,
      tier: "phone",
      photoKind: "exterior",
    })
    expect(other).not.toBe(key)
    expect(await prisma.renderCache.findUnique({ where: { cacheKey: key } })).toBeTruthy()
  })
})

