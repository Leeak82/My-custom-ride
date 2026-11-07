import { afterEach, describe, expect, it } from "vitest"
import sharp from "sharp"
import { deleteUserAccount } from "@/lib/account-delete"
import { prisma } from "@/lib/db"
import { compareTrending, listTrending, setBuildShared, toPublicBuild } from "@/lib/trending"

const createdUsers: string[] = []

afterEach(async () => {
  for (const id of createdUsers.splice(0)) {
    const still = await prisma.user.findUnique({ where: { id } })
    if (still) await deleteUserAccount(id)
  }
})

describe("trending builds", () => {
  it("ranks by likes when they exist and by recency otherwise", () => {
    const older = { id: "a", at: 10, likes: 0, views: 0, saves: 0 }
    const newer = { id: "b", at: 20, likes: 0, views: 0, saves: 0 }
    const liked = { id: "c", at: 5, likes: 3, views: 1, saves: 0 }
    expect([older, newer].sort(compareTrending).map((row) => row.id)).toEqual(["b", "a"])
    expect([newer, liked].sort(compareTrending).map((row) => row.id)).toEqual(["c", "b"])
  })

  it("shows a handle only, never an email, name, or place", () => {
    const card = toPublicBuild({
      id: "render-1",
      title: "Civic on TE37s",
      carLabel: "2018 Honda Civic",
      category: "wheels",
      label: "Volk",
      createdAt: new Date("2026-11-01T00:00:00.000Z"),
      handle: "nightowl",
      email: "ada@example.com",
      name: "Ada Lovelace",
      zip: "78704",
      city: "Austin",
    })
    expect(card.handle).toBe("nightowl")
    expect(JSON.stringify(card)).not.toMatch(/ada@example.com|Lovelace|78704|Austin/)
    expect(toPublicBuild({ ...card, createdAt: new Date(), handle: "  " }).handle).toBeNull()
  })

  it("keeps existing and new renders private until the owner opts in", async () => {
    const owner = await prisma.user.create({
      data: { email: `trend-${crypto.randomUUID()}@example.com`, name: "Ada Lovelace" },
    })
    createdUsers.push(owner.id)
    const deviceId = crypto.randomUUID()
    await prisma.device.create({ data: { id: deviceId, userId: owner.id } })
    const upload = await prisma.upload.create({
      data: { deviceId, userId: owner.id, path: "pending", width: 32, height: 32, mime: "image/jpeg", kind: "exterior" },
    })
    const bytes = await sharp({ create: { width: 32, height: 32, channels: 3, background: { r: 1, g: 2, b: 3 } } }).jpeg().toBuffer()
    const hidden = await prisma.render.create({
      data: {
        deviceId,
        userId: owner.id,
        uploadId: upload.id,
        category: "wheels",
        productId: "enkei-rpf1",
        label: "Enkei RPF1",
        optionLabel: "Gold",
        optionsJson: "{}",
        prompt: "test",
        provider: "demo",
        model: "demo",
        costUsd: 0,
        qaJson: "{}",
        attempts: 1,
        watermarked: false,
        imagePath: "pending",
        displayPath: "pending",
        imageBytes: new Uint8Array(bytes),
        displayBytes: new Uint8Array(bytes),
        photoKind: "exterior",
        title: "Private Civic",
        carLabel: "2018 Honda Civic",
      },
    })
    expect(hidden.sharePublic).toBeNull()
    expect(await listTrending()).toEqual([])
    await expect(setBuildShared({ renderId: hidden.id, deviceId: "someone-else", userId: null, share: true })).rejects.toMatchObject({
      code: "missing_render",
    })
    const shared = await setBuildShared({ renderId: hidden.id, deviceId, userId: owner.id, share: true })
    expect(shared.sharePublic).toBe(true)
    const feed = await listTrending()
    expect(feed).toHaveLength(1)
    expect(feed[0]?.title).toBe("Private Civic")
    expect(feed[0]?.handle).toBeNull()
    expect(JSON.stringify(feed)).not.toMatch(/ada@example.com|Lovelace/)
    await setBuildShared({ renderId: hidden.id, deviceId, userId: owner.id, share: false })
    expect(await listTrending()).toEqual([])
  })
})
