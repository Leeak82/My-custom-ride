import sharp from "sharp"
import { editWithFlux } from "@/lib/ai/flux"
import { geminiAspectRatio, type GeminiUsage } from "@/lib/ai/cost"
import { geminiEndpoint } from "@/lib/ai/gemini"
import { openaiModel } from "@/lib/ai/openai"
import { chooseProvider, readEnv } from "@/lib/ai/providers"
import type { ProviderId } from "@/lib/ai/types"
import { RIDE_COLOR_HEX, studioBasePrompt, type RideColor } from "@/lib/vehicles/popular"
import type { VehicleClass } from "@/lib/catalog"

export type StudioBaseImage = {
  image: Buffer
  provider: ProviderId
  model: string
  demo: boolean
}

const WIDTH = 1536
const HEIGHT = 1024

/** A clean 3/4 base. Demo mode draws locally so tests never call a paid API. */
export async function generateStudioBase(input: {
  year: number
  make: string
  model: string
  color: RideColor
  vehicleClass: VehicleClass
}): Promise<StudioBaseImage> {
  const prompt = studioBasePrompt(input)
  const choice = chooseProvider()
  if (choice.id === "demo" || !choice.ready) return demoStudio(input.color)
  if (choice.id === "openai") {
    const image = await generateWithOpenAI(prompt)
    return { image, provider: "openai", model: openaiModel(), demo: false }
  }
  if (choice.id === "gemini") {
    const image = await generateWithGemini(prompt)
    return { image, provider: "gemini", model: "gemini-3.1-flash-image", demo: false }
  }
  const canvas = await sharp({
    create: { width: WIDTH, height: HEIGHT, channels: 3, background: { r: 214, g: 216, b: 220 } },
  })
    .jpeg()
    .toBuffer()
  const edited = await editWithFlux({ image: canvas, width: WIDTH, height: HEIGHT, prompt })
  return { image: edited.image, provider: "flux", model: edited.model, demo: false }
}

async function generateWithOpenAI(prompt: string) {
  const key = readEnv("OPENAI_API_KEY")
  if (!key) throw new Error("OPENAI_API_KEY is not set")
  const medium = await openaiGeneration(prompt, key, "medium")
  if (medium.ok) return medium.image
  if (!/quality/i.test(medium.message)) throw new Error(medium.message)
  const high = await openaiGeneration(prompt, key, "high")
  if (!high.ok) throw new Error(high.message)
  return high.image
}

async function openaiGeneration(prompt: string, key: string, quality: string): Promise<{ ok: true; image: Buffer } | { ok: false; message: string }> {
  const response = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(180_000),
    body: JSON.stringify({
      model: openaiModel(),
      prompt,
      size: `${WIDTH}x${HEIGHT}`,
      quality,
      output_format: "jpeg",
    }),
  })
  const payload = (await response.json()) as {
    error?: { message?: string }
    data?: Array<{ b64_json?: string; url?: string }>
  }
  if (!response.ok || !payload.data?.[0]) {
    return { ok: false, message: payload.error?.message || `OpenAI image failed (${response.status})` }
  }
  const row = payload.data[0]
  if (row.b64_json) return { ok: true, image: Buffer.from(row.b64_json, "base64") }
  if (row.url) return { ok: true, image: Buffer.from(await (await fetch(row.url)).arrayBuffer()) }
  return { ok: false, message: "OpenAI returned no image" }
}

async function generateWithGemini(prompt: string) {
  const key = readEnv("GEMINI_API_KEY") || readEnv("GOOGLE_API_KEY")
  if (!key) throw new Error("GEMINI_API_KEY is not set")
  const response = await fetch(geminiEndpoint(), {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    signal: AbortSignal.timeout(90_000),
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        responseModalities: ["IMAGE"],
        imageConfig: { imageSize: "1K", aspectRatio: geminiAspectRatio(WIDTH, HEIGHT) },
      },
    }),
  })
  const payload = (await response.json()) as {
    error?: { message?: string }
    usageMetadata?: GeminiUsage
    candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data?: string }; inline_data?: { data?: string } }> } }>
  }
  if (!response.ok) throw new Error(payload.error?.message || `Gemini image failed (${response.status})`)
  const parts = payload.candidates?.[0]?.content?.parts ?? []
  const data = parts.map((part) => part.inlineData?.data || part.inline_data?.data).find(Boolean)
  if (!data) throw new Error("Gemini returned no image")
  return Buffer.from(data, "base64")
}

/** Local stand-in used when IMAGE_PROVIDER=demo. It is not billed. */
export async function demoStudio(color: RideColor): Promise<StudioBaseImage> {
  const paint = RIDE_COLOR_HEX[color] || "#c5c9d1"
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900">
    <rect width="1200" height="900" fill="#d7dbe2"/>
    <ellipse cx="600" cy="760" rx="420" ry="36" fill="#c3c8d1"/>
    <path d="M180 640 L280 520 L520 490 L620 390 L900 380 L1040 500 L1080 640 Z" fill="${paint}" stroke="#2a2e36" stroke-width="8"/>
    <path d="M630 410 L760 408 L900 510 L610 520 Z" fill="#c5d7e6"/>
    <circle cx="380" cy="660" r="70" fill="#1a1c20"/>
    <circle cx="930" cy="660" r="70" fill="#1a1c20"/>
    <circle cx="380" cy="660" r="28" fill="#9aa0a8"/>
    <circle cx="930" cy="660" r="28" fill="#9aa0a8"/>
  </svg>`
  const image = await sharp(Buffer.from(svg)).jpeg({ quality: 86 }).toBuffer()
  return { image, provider: "demo", model: "car-modz-demo", demo: true }
}
