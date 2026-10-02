import fs from "fs"
import sharp from "sharp"
import { afterEach, describe, expect, it } from "vitest"
import { deleteUserAccount } from "@/lib/account-delete"
import { authMethods, emailLoginDecision, EMAIL_SIGNIN_LATER } from "@/lib/auth-methods"
import { prisma } from "@/lib/db"
import { estimateLabel, priceRange } from "@/lib/estimate"
import { deleteBuild, duplicateBuild, listBuilds, renameBuild, createVehicle, updateVehicle, deleteVehicle } from "@/lib/garage"
import { leadStatus } from "@/lib/lead-status"
import { renderPath } from "@/lib/paths"

const createdUsers: string[] = []

afterEach(async () => {
  for (const id of createdUsers.splice(0)) {
    const still = await prisma.user.findUnique({ where: { id } })
    if (still) await deleteUserAccount(id)
  }
})

async function user(tag: string) {
  const row = await prisma.user.create({ data: { email: `${tag}-${crypto.randomUUID()}@example.com` } })
  createdUsers.push(row.id)
  return row
}

async function jpeg() {
  return sharp({
    create: { width: 640, height: 480, channels: 3, background: { r: 20, g: 30, b: 40 } },
  })
    .jpeg()
    .toBuffer()
}

describe("sign-in availability", () => {
  it("hides email in production when Resend is missing and offers Google when it is set", () => {
    expect(authMethods({ resend: "", googleId: "", googleSecret: "", production: true })).toEqual({
      email: false,
      google: false,
      comingSoon: true,
    })
    expect(authMethods({ resend: "", googleId: "id", googleSecret: "secret", production: true })).toEqual({
      email: false,
      google: true,
      comingSoon: false,
    })
    expect(authMethods({ resend: "re_test", googleId: "id", googleSecret: "secret", production: true }).email).toBe(false)
    expect(authMethods({ resend: "re_test", googleId: "id", googleSecret: "secret", production: true, emailLogin: true })).toEqual({
      email: true,
      google: true,
      comingSoon: false,
    })
    expect(authMethods({ resend: "", googleId: "", googleSecret: "", production: false }).email).toBe(true)
    expect(emailLoginDecision({ EMAIL_FROM: "", RESEND_SANDBOX: "" }, true)).toBe("off")
    expect(emailLoginDecision({ EMAIL_FROM: "My Custom Ride <renders@mycustomride.app>", RESEND_SANDBOX: "1" }, true)).toBe("off")
    expect(emailLoginDecision({ EMAIL_FROM: "My Custom Ride <renders@mycustomride.app>" }, true)).toBe("check")
    expect(emailLoginDecision({ EMAIL_FROM: "", EMAIL_LOGIN_ENABLED: "1" }, true)).toBe("on")
    expect(emailLoginDecision({ EMAIL_FROM: "My Custom Ride <renders@mycustomride.app>", EMAIL_LOGIN_ENABLED: "0" }, true)).toBe("off")
    expect(EMAIL_SIGNIN_LATER).not.toMatch(/not configured/i)
  })
})

describe("catalog estimate", () => {
  it("sums published ranges and skips notes with no price", () => {
    expect(priceRange("About $450–750 each")).toEqual({ low: 450, high: 750 })
    expect(priceRange("About $1,400–2,000")).toEqual({ low: 1400, high: 2000 })
    expect(priceRange("Preview only. Not a catalog SKU.")).toBeNull()
    expect(estimateLabel(["About $450–750 each", "About $20", null])).toBe("About $470–$770")
    expect(estimateLabel([null, "No price"])).toBe("No catalog price on these parts")
  })
})

describe("quote status", () => {
  it("follows whether a shop was matched and emailed", () => {
    expect(leadStatus({ emailed: true, shopSlug: "northline" })).toBe("sent")
    expect(leadStatus({ emailed: false, shopSlug: "northline" })).toBe("requested")
    expect(leadStatus({ emailed: false, shopSlug: null })).toBe("saved")
  })
})

describe("garage records", () => {
  it("stores a vehicle, groups a render chain as one build, and renames, copies, and deletes it", async () => {
    const owner = await user("garage")
    const deviceId = crypto.randomUUID()
    await prisma.device.create({ data: { id: deviceId, userId: owner.id } })
    const vehicle = await createVehicle(owner.id, { year: 2019, make: "Honda", model: "Civic", trim: "Si" })
    expect(vehicle.year).toBe(2019)
    const edited = await updateVehicle(owner.id, vehicle.id, { year: 2020, make: "Honda", model: "Civic", trim: "Sport" })
    expect(edited.trim).toBe("Sport")

    const upload = await prisma.upload.create({
      data: {
        deviceId,
        userId: owner.id,
        path: "pending",
        width: 640,
        height: 480,
        mime: "image/jpeg",
        kind: "exterior",
      },
    })
    const bytes = await jpeg()
    const parent = await prisma.render.create({
      data: {
        deviceId,
        userId: owner.id,
        uploadId: upload.id,
        category: "wheels",
        productId: "rays-te37",
        label: "Volk Racing TE37",
        optionLabel: "Bronze",
        optionsJson: JSON.stringify({ finish: "Bronze", _vehicle: { year: 2020, make: "Honda", model: "Civic", trim: "Sport" } }),
        prompt: "test",
        provider: "demo",
        model: "car-modz-demo",
        demo: true,
        costUsd: 0,
        qaJson: JSON.stringify({ inside: 1, outside: 0, retried: false, passed: true }),
        attempts: 1,
        watermarked: false,
        imagePath: "pending",
        displayPath: "pending",
        carLabel: "2020 Honda Civic Sport",
        title: "2020 Honda Civic Sport",
        photoKind: "exterior",
      },
    })
    const leaf = await prisma.render.create({
      data: {
        deviceId,
        userId: owner.id,
        uploadId: upload.id,
        parentRenderId: parent.id,
        category: "tint",
        productId: "tint-20",
        label: "20% ceramic tint",
        optionLabel: "",
        optionsJson: "{}",
        prompt: "test",
        provider: "demo",
        model: "car-modz-demo",
        demo: true,
        costUsd: 0,
        qaJson: JSON.stringify({ inside: 1, outside: 0, retried: false, passed: true }),
        attempts: 1,
        watermarked: false,
        imagePath: "pending",
        displayPath: "pending",
        carLabel: "2020 Honda Civic Sport",
        title: "2020 Honda Civic Sport",
        photoKind: "exterior",
      },
    })
    for (const row of [parent, leaf]) {
      const image = renderPath(row.id, "clean")
      const display = renderPath(row.id, "display")
      fs.writeFileSync(image, bytes)
      fs.writeFileSync(display, bytes)
      await prisma.render.update({ where: { id: row.id }, data: { imagePath: image, displayPath: display } })
    }

    const builds = await listBuilds(owner.id)
    expect(builds).toHaveLength(1)
    expect(builds[0]?.id).toBe(leaf.id)
    expect(builds[0]?.parts.map((part) => part.productId)).toEqual(["rays-te37", "tint-20"])
    expect(builds[0]?.estimateLabel).toMatch(/About \$/)
    expect(builds[0]?.vehicle?.model).toBe("Civic")

    const renamed = await renameBuild(owner.id, leaf.id, "Weekend Civic")
    expect(renamed.title).toBe("Weekend Civic")
    const copy = await duplicateBuild(owner.id, deviceId, leaf.id)
    expect(copy.id).not.toBe(leaf.id)
    expect(copy.title).toBe("Copy of Weekend Civic")
    expect(await listBuilds(owner.id)).toHaveLength(2)

    await prisma.lead.create({
      data: {
        userId: owner.id,
        name: "Ada",
        email: owner.email,
        phone: "5125550100",
        zip: "78704",
        car: "2020 Honda Civic Sport",
        modsJson: JSON.stringify([{ label: "Volk Racing TE37", option: "Bronze" }]),
        renderId: leaf.id,
        status: "requested",
        shopSlug: "northline",
      },
    })

    await deleteBuild(owner.id, copy.id)
    expect(await listBuilds(owner.id)).toHaveLength(1)
    await deleteVehicle(owner.id, vehicle.id)
    expect(await prisma.vehicle.count({ where: { userId: owner.id } })).toBe(0)

    await deleteUserAccount(owner.id)
    createdUsers.splice(createdUsers.indexOf(owner.id), 1)
    expect(await prisma.user.findUnique({ where: { id: owner.id } })).toBeNull()
    expect(await prisma.render.count({ where: { userId: owner.id } })).toBe(0)
    expect(await prisma.lead.count({ where: { userId: owner.id } })).toBe(0)
  })

  it("keeps two intro versions on one build", async () => {
    const owner = await user("variants")
    const deviceId = crypto.randomUUID()
    await prisma.device.create({ data: { id: deviceId, userId: owner.id } })
    const upload = await prisma.upload.create({
      data: {
        deviceId,
        userId: owner.id,
        path: "pending",
        width: 640,
        height: 480,
        mime: "image/jpeg",
        kind: "exterior",
      },
    })
    const bytes = await jpeg()
    const shared = {
      deviceId,
      userId: owner.id,
      uploadId: upload.id,
      category: "wheels",
      productId: "rays-te37",
      label: "Volk Racing TE37",
      optionLabel: "Black",
      optionsJson: "{}",
      prompt: "test",
      provider: "demo",
      model: "car-modz-demo",
      demo: true,
      costUsd: 0,
      qaJson: JSON.stringify({ inside: 1, outside: 0, retried: false, passed: true }),
      attempts: 1,
      watermarked: false,
      imagePath: "pending",
      displayPath: "pending",
      carLabel: "2018 Ford F-150",
      title: "2018 Ford F-150",
      photoKind: "exterior",
    }
    const versionA = await prisma.render.create({ data: shared })
    const versionB = await prisma.render.create({ data: { ...shared, variantOfId: versionA.id } })
    for (const row of [versionA, versionB]) {
      const image = renderPath(row.id, "clean")
      const display = renderPath(row.id, "display")
      fs.writeFileSync(image, bytes)
      fs.writeFileSync(display, bytes)
      await prisma.render.update({ where: { id: row.id }, data: { imagePath: image, displayPath: display } })
    }

    const builds = await listBuilds(owner.id)
    expect(builds).toHaveLength(1)
    expect(builds[0]?.id).toBe(versionA.id)
    expect(builds[0]?.versions.map((version) => version.label)).toEqual(["A", "B"])
    expect(builds[0]?.versions.map((version) => version.id)).toEqual([versionA.id, versionB.id])

    const copy = await duplicateBuild(owner.id, deviceId, versionA.id)
    expect(copy.versions).toHaveLength(2)
    expect(copy.versions.map((version) => version.label)).toEqual(["A", "B"])
    expect(await listBuilds(owner.id)).toHaveLength(2)

    await deleteBuild(owner.id, versionA.id)
    expect(await prisma.render.count({ where: { id: { in: [versionA.id, versionB.id] } } })).toBe(0)
    expect(await listBuilds(owner.id)).toHaveLength(1)
  })
})
