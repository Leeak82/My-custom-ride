import fs from "fs"
import path from "path"
import { prisma } from "@/lib/db"
import { normalizePhoto } from "@/lib/images"
import { JobError } from "@/lib/render-job"
import { hitRateLimit } from "@/lib/rate-limit"
import { generateStudioBase } from "@/lib/vehicle-base-image"
import { bodyStyleFor, licensedRideSample } from "@/lib/vehicles/samples"
import {
  catalogBody,
  vehicleBaseKey,
  type RideColor,
  type RideRequest,
} from "@/lib/vehicles/popular"

const STALE_MS = 3 * 60 * 1000
const STUDIO_NOTE = "Studio base photo. Your own photo is more accurate."
const DEMO_NOTE = "AI preview, actual results vary"

const inflight = new Map<string, Promise<void>>()

export type ReadyBase = {
  status: "ready"
  bytes: Buffer
  source: "licensed" | "generated"
  credit: string
  note: string
  demo: boolean
  body: string
}

export type PendingBase = { status: "pending" }

/** Licensed Wikimedia file, or a cached studio image. A miss starts one generation and returns pending. */
export async function prepareVehicleBase(input: RideRequest & { deviceId: string }): Promise<ReadyBase | PendingBase> {
  const licensed = licensedRideSample(input.make, input.model)
  if (licensed) {
    if (!licensed.src.startsWith("/samples/") || licensed.src.includes("..")) {
      throw new JobError(500, "base_failed", "Could not open that sample photo.")
    }
    const file = path.join(process.cwd(), "public", licensed.src.slice(1))
    return {
      status: "ready",
      bytes: fs.readFileSync(file),
      source: "licensed",
      credit: licensed.credit,
      note: licensed.credit,
      demo: false,
      body: bodyFor(input),
    }
  }

  const cacheKey = vehicleBaseKey(input)
  const row = await prisma.vehicleBase.findUnique({ where: { cacheKey } })
  if (row?.status === "ready" && row.bytes) {
    return {
      status: "ready",
      bytes: Buffer.from(row.bytes),
      source: "generated",
      credit: "",
      note: row.demo ? DEMO_NOTE : STUDIO_NOTE,
      demo: row.demo,
      body: bodyFor(input),
    }
  }
  if (row?.status === "pending" && Date.now() - row.updatedAt.getTime() < STALE_MS) {
    return { status: "pending" }
  }
  if (row?.status === "failed" && !input.retry) {
    throw new JobError(422, "base_failed", row.error || "Could not create that photo. Try again.")
  }

  await assertGenerationBudget(input.deviceId)

  let ownedId = row?.id
  if (!ownedId) {
    try {
      const created = await prisma.vehicleBase.create({
        data: {
          cacheKey,
          year: input.year,
          make: input.make,
          model: input.model,
          color: input.color,
          status: "pending",
          source: "generated",
        },
      })
      ownedId = created.id
    } catch (error) {
      if (!isUnique(error)) throw error
      return { status: "pending" }
    }
  } else {
    const taken = await prisma.vehicleBase.updateMany({
      where: {
        id: ownedId,
        OR: [{ status: "failed" }, { status: "pending", updatedAt: { lt: new Date(Date.now() - STALE_MS) } }],
      },
      data: { status: "pending", error: "" },
    })
    if (taken.count === 0) return { status: "pending" }
  }

  startGeneration(ownedId, { ...input, cacheKey })
  return { status: "pending" }
}

export async function waitForVehicleBase(cacheKey: string, timeoutMs = 10_000) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    const row = await prisma.vehicleBase.findUnique({ where: { cacheKey } })
    if (row?.status === "ready" || row?.status === "failed") return row
    await new Promise((resolve) => setTimeout(resolve, 40))
  }
  throw new Error("vehicle base timed out")
}

/** A restart kills the in-memory generator. The next pick starts it again. */
export async function failInterruptedVehicleBases() {
  await prisma.vehicleBase.updateMany({
    where: { status: "pending" },
    data: { status: "failed", error: "Could not create that photo. Try again." },
  })
}

export function bodyFor(input: { make: string; model: string; vehicleClass: "car" | "motorcycle" }) {
  return (
    catalogBody(input.make, input.model) ||
    bodyStyleFor({
      vehicleType: input.vehicleClass === "motorcycle" ? "motorcycle" : undefined,
      model: input.model,
    })
  )
}

async function assertGenerationBudget(deviceId: string) {
  if (await hitRateLimit(`vehicle-base:device:${deviceId}`, 8, 60 * 60)) {
    throw new JobError(429, "rate_limited", "Too many new vehicle photos from this device. Try again in a little while.")
  }
  if (await hitRateLimit("vehicle-base:global", 40, 60 * 60)) {
    throw new JobError(429, "rate_limited", "Vehicle photos are busy right now. Try again in a little while.")
  }
}

function startGeneration(id: string, input: RideRequest & { cacheKey: string }) {
  if (inflight.has(id)) return
  const task = (async () => {
    try {
      const generated = await generateStudioBase({
        year: input.year,
        make: input.make,
        model: input.model,
        color: input.color as RideColor,
        vehicleClass: input.vehicleClass,
      })
      const normalized = await normalizePhoto(generated.image, 1600)
      await prisma.vehicleBase.update({
        where: { id },
        data: {
          status: "ready",
          bytes: normalized.jpeg,
          width: normalized.width,
          height: normalized.height,
          provider: generated.provider,
          demo: generated.demo,
          source: "generated",
          credit: "",
          error: "",
        },
      })
    } catch (error) {
      console.error(JSON.stringify({ event: "vehicle_base_failed", message: error instanceof Error ? error.message.slice(0, 300) : "failed" }))
      await prisma.vehicleBase.update({
        where: { id },
        data: { status: "failed", error: "Could not create that photo. Try again.", bytes: null },
      }).catch(() => undefined)
    } finally {
      inflight.delete(id)
    }
  })()
  inflight.set(id, task)
}

function isUnique(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && (error as { code: string }).code === "P2002"
}
