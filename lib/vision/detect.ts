import sharp from "sharp"
import { looksHeadOn } from "@/lib/framing"
import { chatCostUsd } from "@/lib/ai/cost"
import { logCostEvent } from "@/lib/ai/cost-log"
import { parseCabinRegion, type CabinRegion } from "@/lib/cabin"
import { parseVehicleYear } from "@/lib/vehicles/picker-state"
import { readEnv } from "@/lib/ai/providers"

export const VISION_SYSTEM_PROMPT = [
  "Classify a vehicle photo. Reply with JSON only: kind (interior or exterior), angle (side, three-quarter, front, rear, or unknown), vehicleClass (car or motorcycle), make, model, year, cabinRegion.",
  "cabinRegion is headliner, carpet, trunk, seats, dash, or unknown. Use headliner when the roof lining is the subject. Use carpet when the floor covering is the subject. Use trunk when the cargo area, trunk floor, or hatch floor is the subject. Use null for cabinRegion on an exterior photo. Do not invent a region that is not in the frame.",
  "A cabin photo can still name the vehicle. Use the steering-wheel badge, dash shape, seat pattern, shifter, and any model script that is actually visible. Return null for make, model, and year when those cues are not in the frame. Do not guess a model from a plain seat or a dark cabin.",
  "For an interior photo set angle to unknown. Do not label a cabin as front.",
  "A motorcycle is a two-wheeled motorcycle. Use null for vehicleClass, make, model, or year when you are not confident. Do not invent a trim or a plate. year is a number or null.",
  "Also return trim, body (sedan, coupe, hatch, wagon, suv, van, truck, convertible, motorcycle, or unknown), color, yearMin, yearMax, and confidence from 0 to 1.",
  "yearMin and yearMax are the likely generation when a single year is unclear. confidence below 0.6 means you are unsure: still return make and model when those are visible, and leave year and trim null.",
].join(" ")

export type PhotoDetection = {
  source: "openai" | "local"
  kind: "exterior" | "interior"
  angle: "side" | "three-quarter" | "front" | "rear" | "unknown"
  headOn: boolean
  /** Null when the classifier did not decide. The local pass never guesses a motorcycle. */
  vehicleClass: "car" | "motorcycle" | null
  make: string | null
  model: string | null
  year: number | null
  yearMin: number | null
  yearMax: number | null
  trim: string | null
  body: string | null
  color: string | null
  /** 0 to 1. Below 0.6 the studio prefills only make and model. */
  confidence: number
  /** Null on an exterior photo and on the local pass, which does not guess a cabin area. */
  cabinRegion: CabinRegion | null
  note: string
}

export async function detectPhoto(image: Buffer): Promise<PhotoDetection> {
  const key = readEnv("OPENAI_API_KEY")
  if (!key) {
    const local = await detectLocal(image)
    return {
      ...local,
      note: "No OPENAI_API_KEY, so this is a local guess of interior, exterior, and angle. Make, model, year, and cabin area are left blank. Motorcycles are not identified by this local pass.",
    }
  }
  try {
    return await detectOpenAI(image, key)
  } catch (error) {
    const local = await detectLocal(image)
    return {
      ...local,
      note: `Vision call failed (${error instanceof Error ? error.message : "error"}). Showing the local angle guess only. Make, model, year, cabin area, and motorcycle-or-car are blank.`,
    }
  }
}

export async function detectLocal(image: Buffer): Promise<PhotoDetection> {
  const width = 64
  const height = 48
  const gray = await sharp(image).rotate().resize(width, height, { fit: "fill" }).grayscale().raw().toBuffer()
  const mean = (x0: number, x1: number, y0: number, y1: number) => {
    let sum = 0
    let count = 0
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        sum += gray[y * width + x]
        count += 1
      }
    }
    return count ? sum / count : 0
  }
  const top = mean(0, width, 0, Math.floor(height * 0.22))
  const bottom = mean(0, width, Math.floor(height * 0.62), height)
  const kind: PhotoDetection["kind"] = top > bottom + 18 ? "exterior" : "interior"
  const framing = await looksHeadOn(image)
  let angle: PhotoDetection["angle"] = "side"
  if (kind === "interior") angle = "unknown"
  else if (framing.headOn) angle = "front"
  else if (framing.symmetry < 40) angle = "three-quarter"
  return {
    source: "local",
    kind,
    angle,
    headOn: kind === "exterior" && framing.headOn,
    vehicleClass: null,
    make: null,
    model: null,
    year: null,
    yearMin: null,
    yearMax: null,
    trim: null,
    body: null,
    color: null,
    confidence: 0.25,
    cabinRegion: null,
    note: "Local guess only. Motorcycles and cabin area are not identified by this pass.",
  }
}

async function detectOpenAI(image: Buffer, key: string): Promise<PhotoDetection> {
  const small = await sharp(image).rotate().resize({ width: 512, withoutEnlargement: true }).jpeg({ quality: 70 }).toBuffer()
  const model = process.env.OPENAI_VISION_MODEL || "gpt-4.1-mini"
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      max_tokens: 280,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: VISION_SYSTEM_PROMPT,
        },
        {
          role: "user",
          content: [
            { type: "text", text: "Classify this photo." },
            { type: "image_url", image_url: { url: `data:image/jpeg;base64,${small.toString("base64")}`, detail: "low" } },
          ],
        },
      ],
    }),
  })
  if (!response.ok) throw new Error(`OpenAI vision HTTP ${response.status}`)
  const body = (await response.json()) as {
    usage?: { prompt_tokens?: number; completion_tokens?: number }
    choices?: { message?: { content?: string } }[]
  }
  const cost = chatCostUsd(model, body.usage)
  logCostEvent("vision_cost", { model, usd: cost.usd, note: cost.note })
  const raw = body.choices?.[0]?.message?.content
  if (!raw) throw new Error("OpenAI vision returned no text")
  const parsed = detectionFromModel(JSON.parse(raw) as VisionPayload)
  return {
    source: "openai",
    ...parsed,
    note: `Guess from ${model}. Confirm or edit it before the catalog is filtered.`,
  }
}

export type VisionPayload = {
  kind?: string
  angle?: string
  vehicleClass?: string | null
  make?: string | null
  model?: string | null
  year?: number | string | null
  yearMin?: number | string | null
  yearMax?: number | string | null
  trim?: string | null
  body?: string | null
  color?: string | null
  confidence?: number | string | null
  cabinRegion?: string | null
}

export function parseCachedDetection(json: string | null | undefined): PhotoDetection | null {
  if (!json) return null
  try {
    const value = JSON.parse(json) as PhotoDetection
    if (value?.kind !== "exterior" && value?.kind !== "interior") return null
    if (value.source !== "openai" && value.source !== "local") return null
    return value
  } catch {
    return null
  }
}

export function detectionFromModel(parsed: VisionPayload): Omit<PhotoDetection, "source" | "note"> {
  const kind = parsed.kind === "interior" ? "interior" : "exterior"
  const angle = kind === "interior" ? "unknown" : normalizeAngle(parsed.angle)
  return {
    kind,
    angle,
    headOn: kind === "exterior" && angle === "front",
    vehicleClass: parsed.vehicleClass === "motorcycle" ? "motorcycle" : parsed.vehicleClass === "car" ? "car" : null,
    make: cleanName(parsed.make),
    model: cleanName(parsed.model),
    year: parseVehicleYear(parsed.year),
    yearMin: parseVehicleYear(parsed.yearMin),
    yearMax: parseVehicleYear(parsed.yearMax),
    trim: cleanName(parsed.trim),
    body: cleanName(parsed.body),
    color: cleanName(parsed.color),
    confidence: confidenceScore(parsed.confidence, cleanName(parsed.make), cleanName(parsed.model), parseVehicleYear(parsed.year)),
    cabinRegion: parseCabinRegion(parsed.cabinRegion, kind),
  }
}

function confidenceScore(value: number | string | null | undefined, make: string | null, model: string | null, year: number | null) {
  if (typeof value === "number" && value >= 0 && value <= 1) return value
  if (typeof value === "string") {
    const text = value.trim().toLowerCase()
    if (text === "high") return 0.8
    if (text === "low") return 0.4
    const number = Number(text)
    if (number >= 0 && number <= 1) return number
  }
  if (make && model && year) return 0.75
  if (make && model) return 0.45
  return 0.3
}

function normalizeAngle(value?: string): PhotoDetection["angle"] {
  const text = (value || "").toLowerCase()
  if (text.includes("three") || text.includes("3/4") || text.includes("quarter")) return "three-quarter"
  if (text === "front" || text.includes("head")) return "front"
  if (text === "rear" || text.includes("back")) return "rear"
  if (text === "side" || text.includes("profile")) return "side"
  return "unknown"
}

function cleanName(value?: string | null) {
  const text = value?.trim()
  if (!text || text.toLowerCase() === "null" || text.toLowerCase() === "unknown") return null
  return text.slice(0, 60)
}
