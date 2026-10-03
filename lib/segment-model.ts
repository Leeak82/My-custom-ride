import fs from "fs"
import path from "path"
import sharp from "sharp"
import { dataDir } from "@/lib/paths"

const MODEL = "Xenova/segformer-b0-finetuned-ade-512-512"
const VEHICLE = new Set(["car", "bus", "truck", "van", "trailer"])
const GLASS = new Set(["windowpane"])

export type PhotoSegments = {
  width: number
  height: number
  vehicle: Uint8Array
  glass: Uint8Array
}

let loader: Promise<((image: Buffer) => Promise<PhotoSegments | null>) | null> | null = null

/** onnxruntime on top of Next and sharp does not fit in a 512Mi Render instance. */
export const SEGMENT_MEMORY_LIMIT = 768 * 1024 * 1024

export function segmentationAllowed(input: { flag?: string; vitest?: boolean; memoryLimit?: number; rss?: number }) {
  if (input.flag === "0") return false
  if (input.flag === "1") return true
  if (input.vitest) return false
  const limit = input.memoryLimit ?? 0
  if (limit > 0 && limit <= SEGMENT_MEMORY_LIMIT) return false
  if ((input.rss ?? 0) >= 192 * 1024 * 1024 && limit > 0 && limit <= 1024 * 1024 * 1024) return false
  return true
}

export function cgroupMemoryLimit() {
  const reported = typeof process.constrainedMemory === "function" ? process.constrainedMemory() : 0
  if (reported > 0) return reported
  for (const file of ["/sys/fs/cgroup/memory.max", "/sys/fs/cgroup/memory/memory.limit_in_bytes"]) {
    try {
      const raw = fs.readFileSync(/*turbopackIgnore: true*/ file, "utf8").trim()
      if (!raw || raw === "max") continue
      const value = Number(raw)
      if (Number.isFinite(value) && value > 0 && value < 1e15) return value
    } catch {
      // This host has no cgroup memory file.
    }
  }
  return 0
}

export function segmentationModelEnabled() {
  return segmentationAllowed({
    flag: process.env.SEGMENT_MODEL,
    vitest: Boolean(process.env.VITEST),
    memoryLimit: cgroupMemoryLimit(),
    rss: process.memoryUsage().rss,
  })
}

let skippedLogged = false

/** ADE20K SegFormer. Wheels are not a class; the caller still locates tires inside the vehicle. */

export async function segmentPhoto(image: Buffer): Promise<PhotoSegments | null> {
  if (!segmentationModelEnabled()) {
    if (!skippedLogged && process.env.SEGMENT_MODEL !== "0" && !process.env.VITEST) {
      skippedLogged = true
      console.log(JSON.stringify({
        event: "segment_model_skipped",
        rss: process.memoryUsage().rss,
        limit: cgroupMemoryLimit(),
      }))
    }
    return null
  }
  try {
    const run = await getRunner()
    if (!run) return null
    return await run(image)
  } catch (error) {
    console.warn(JSON.stringify({ event: "segment_model_failed", message: String(error).slice(0, 300) }))
    loader = Promise.resolve(null)
    return null
  }
}

async function getRunner() {
  if (!loader) loader = loadRunner()
  return loader
}

async function loadRunner() {
  const { env, pipeline, RawImage } = await import("@huggingface/transformers")
  env.cacheDir = process.env.TRANSFORMERS_CACHE || path.join(dataDir(), "models")
  env.allowLocalModels = true
  const segmenter = await pipeline("image-segmentation", MODEL, { dtype: "q8" })
  return async (image: Buffer): Promise<PhotoSegments | null> => {
    const png = await sharp(image).resize(512, 512, { fit: "fill" }).png().toBuffer()
    const raw = await RawImage.fromBlob(new Blob([new Uint8Array(png)], { type: "image/png" }))
    const segments = await segmenter(raw)
    if (!segments.length) return null
    const width = segments[0].mask.width
    const height = segments[0].mask.height
    const vehicle = new Uint8Array(width * height)
    const glass = new Uint8Array(width * height)
    for (const segment of segments) {
      const label = (segment.label || "").toLowerCase()
      const target = VEHICLE.has(label) ? vehicle : GLASS.has(label) ? glass : null
      if (!target) continue
      paintMask(target, segment.mask.data, segment.mask.channels)
    }
    return { width, height, vehicle, glass }
  }
}

function paintMask(target: Uint8Array, data: Uint8ClampedArray | Uint8Array, channels: number) {
  const step = Math.max(1, channels)
  for (let i = 0; i < target.length; i++) {
    if (data[i * step] > 127) target[i] = 255
  }
}
