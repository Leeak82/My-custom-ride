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

export function segmentationModelEnabled() {
  if (process.env.SEGMENT_MODEL === "0") return false
  if (process.env.VITEST && process.env.SEGMENT_MODEL !== "1") return false
  return true
}

/** ADE20K SegFormer. Wheels are not a class; the caller still locates tires inside the vehicle. */
export async function segmentPhoto(image: Buffer): Promise<PhotoSegments | null> {
  if (!segmentationModelEnabled()) return null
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
