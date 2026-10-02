import crypto from "crypto"
import sharp from "sharp"
import { describe, expect, it, vi } from "vitest"
import { prisma } from "@/lib/db"
import { createRender, JobError, saveUpload } from "@/lib/render-job"

vi.mock("@/lib/ai/pipeline", async () => {
  const actual = await vi.importActual<typeof import("@/lib/ai/pipeline")>("@/lib/ai/pipeline")
  const visible = await vi.importActual<typeof import("@/lib/visible")>("@/lib/visible")
  return {
    ...actual,
    runEditPipeline: vi.fn(async () => {
      throw new visible.NoVisibleChangeError()
    }),
  }
})

describe("unchanged renders", () => {
  it("refunds a render that does not change the photo", async () => {
    const deviceId = crypto.randomUUID()
    await prisma.device.create({ data: { id: deviceId } })
    const user = await prisma.user.create({ data: { email: `still-${deviceId}@example.com` } })
    const image = await sharp({
      create: { width: 640, height: 480, channels: 3, background: { r: 41, g: 42, b: 43 } },
    })
      .jpeg()
      .toBuffer()
    const upload = await saveUpload({
      deviceId,
      userId: user.id,
      bytes: image,
      mime: "image/jpeg",
      kind: "exterior",
      ip: `still-${deviceId}`,
    })
    await expect(
      createRender({
        deviceId,
        userId: user.id,
        uploadId: upload.id,
        productId: "enkei-rpf1",
        options: { finish: "Gold", size: "17x9" },
        ip: `still-render-${deviceId}`,
      }),
    ).rejects.toMatchObject({ status: 422, code: "no_visible_change" })
    expect((await prisma.user.findUnique({ where: { id: user.id } }))?.introUsed).toBe(0)
    await expect(Promise.reject(new JobError(422, "no_visible_change", "unused"))).rejects.toBeInstanceOf(JobError)
  })
})
