import crypto from "crypto"
import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/db"
import { prepareVehicleBase, waitForVehicleBase } from "@/lib/vehicle-base"
import { parseRideRequest, searchRides, studioBasePrompt, vehicleBaseKey } from "@/lib/vehicles/popular"

describe("ride search", () => {
  it("keeps a visual grid of popular rides and matches type-ahead", () => {
    const popular = searchRides("")
    expect(popular.map((ride) => ride.model)).toEqual([
      "1500",
      "F-150",
      "Silverado",
      "Tacoma",
      "Civic",
      "Mustang",
      "Camaro",
      "Wrangler",
      "Model 3",
      "MT-07",
    ])
    expect(popular.find((ride) => ride.model === "MT-07")?.photo).toBe("/samples/motorcycle-mt07.jpg")
    expect(popular.find((ride) => ride.model === "MT-07")?.credit).toMatch(/Wikimedia/)
    expect(searchRides("f150").map((ride) => ride.model)).toContain("F-150")
    expect(searchRides("mt07").some((ride) => ride.model === "MT-07")).toBe(true)
    expect(searchRides("2018 mustang")[0]).toMatchObject({ model: "Mustang", year: 2018 })
    expect(searchRides("motorcycle").every((ride) => ride.vehicleClass === "motorcycle")).toBe(true)
    expect(searchRides("not-a-car")).toEqual([])
  })

  it("caches by year, make, model, and color", () => {
    expect(vehicleBaseKey({ year: 2024, make: "Honda", model: "Civic", color: "Red" })).toBe("2024|honda|civic|red")
    expect(vehicleBaseKey({ year: 2024, make: "Honda", model: "Civic", color: "Blue" })).not.toBe(
      vehicleBaseKey({ year: 2024, make: "Honda", model: "Civic", color: "Red" }),
    )
    expect(studioBasePrompt({ year: 2024, make: "Ram", model: "1500", color: "White", vehicleClass: "car" })).toMatch(/three-quarter/i)
    expect(parseRideRequest({ year: 2024, make: "Honda", model: "Civic", color: "red", class: "car" })).toMatchObject({
      year: 2024,
      color: "Red",
      vehicleClass: "car",
    })
    expect(parseRideRequest({ year: 1980, make: "Honda", model: "Civic" })).toEqual({ error: "Enter a year from 1990 on." })
  })
})

describe("vehicle base photos", () => {
  it("uses the licensed photo and does not spend a render credit", async () => {
    const deviceId = crypto.randomUUID()
    const user = await prisma.user.create({ data: { email: `base-${deviceId}@example.com`, introUsed: 0 } })
    const ready = await prepareVehicleBase({
      deviceId,
      year: 2024,
      make: "Yamaha",
      model: "MT-07",
      trim: "",
      color: "Yellow",
      vehicleClass: "motorcycle",
      retry: true,
    })
    expect(ready.status).toBe("ready")
    if (ready.status !== "ready") return
    expect(ready.source).toBe("licensed")
    expect(ready.credit).toMatch(/CC BY 4.0/)
    expect(ready.bytes.subarray(0, 3).toString("hex")).toBe("ffd8ff")
    expect(await prisma.vehicleBase.count()).toBe(0)
    const fresh = await prisma.user.findUnique({ where: { id: user.id } })
    expect(fresh?.introUsed).toBe(0)
    expect(await prisma.render.count({ where: { userId: user.id } })).toBe(0)
    expect(await prisma.creditEntry.count({ where: { userId: user.id } })).toBe(0)
  })

  it("generates a studio base once and reuses it for the same color", async () => {
    const deviceId = crypto.randomUUID()
    const user = await prisma.user.create({ data: { email: `gen-${deviceId}@example.com` } })
    const request = {
      deviceId,
      year: 2024,
      make: "Honda",
      model: "Civic",
      trim: "Sport",
      color: "Red" as const,
      vehicleClass: "car" as const,
      retry: true,
    }
    const first = await prepareVehicleBase(request)
    expect(first.status).toBe("pending")
    const row = await waitForVehicleBase(vehicleBaseKey(request))
    expect(row?.status).toBe("ready")
    expect(row?.demo).toBe(true)
    expect(row?.width).toBeGreaterThanOrEqual(320)
    const second = await prepareVehicleBase(request)
    expect(second.status).toBe("ready")
    if (second.status === "ready") expect(second.demo).toBe(true)
    expect(await prisma.vehicleBase.count({ where: { cacheKey: vehicleBaseKey(request) } })).toBe(1)

    const blue = { ...request, color: "Blue" as const }
    expect((await prepareVehicleBase(blue)).status).toBe("pending")
    await waitForVehicleBase(vehicleBaseKey(blue))
    expect(await prisma.vehicleBase.count()).toBe(2)
    const fresh = await prisma.user.findUnique({ where: { id: user.id } })
    expect(fresh?.introUsed).toBe(0)
    expect(await prisma.render.count({ where: { userId: user.id } })).toBe(0)
  })
})
