import sharp from "sharp"
import { looksHeadOn } from "@/lib/framing"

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
  note: string
}

export async function detectPhoto(image: Buffer): Promise<PhotoDetection> {
  const key = process.env.OPENAI_API_KEY
  if (!key) {
    const local = await detectLocal(image)
    return {
      ...local,
      note: "No OPENAI_API_KEY, so this is a local guess of interior, exterior, and angle. Make, model, and year are left blank. Motorcycles are not identified by this local pass.",
    }
  }
  try {
    return await detectOpenAI(image, key)
  } catch (error) {
    const local = await detectLocal(image)
    return {
      ...local,
      note: `Vision call failed (${error instanceof Error ? error.message : "error"}). Showing the local angle guess only. Make, model, year, and motorcycle-or-car are blank.`,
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
    note: "Local guess only. Motorcycles are not identified by this pass.",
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
      max_tokens: 220,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            "Classify a vehicle photo. Reply with JSON only: kind (interior or exterior), angle (side, three-quarter, front, rear, or unknown), vehicleClass (car or motorcycle), make, model, year. A motorcycle is a two-wheeled motorcycle. Use null for vehicleClass, make, model, or year when you are not confident. Do not invent a trim or a plate. year is a number or null.",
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
  const body = (await response.json()) as { choices?: { message?: { content?: string } }[] }
  const raw = body.choices?.[0]?.message?.content
  if (!raw) throw new Error("OpenAI vision returned no text")
  const parsed = JSON.parse(raw) as {
    kind?: string
    angle?: string
    vehicleClass?: string | null
    make?: string | null
    model?: string | null
    year?: number | string | null
  }
  const kind = parsed.kind === "interior" ? "interior" : "exterior"
  const angle = normalizeAngle(parsed.angle)
  const year = typeof parsed.year === "number" ? parsed.year : Number(parsed.year)
  return {
    source: "openai",
    kind,
    angle,
    headOn: kind === "exterior" && angle === "front",
    vehicleClass: parsed.vehicleClass === "motorcycle" ? "motorcycle" : parsed.vehicleClass === "car" ? "car" : null,
    make: cleanName(parsed.make),
    model: cleanName(parsed.model),
    year: Number.isFinite(year) && year > 1980 && year < 2100 ? year : null,
    note: `Guess from ${model}. Confirm or edit it before the catalog is filtered.`,
  }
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
