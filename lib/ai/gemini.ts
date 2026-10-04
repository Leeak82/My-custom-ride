import { estimateCostUsd, geminiAspectRatio, geminiCostFromUsage, type GeminiUsage } from "@/lib/ai/cost"
import { readEnv } from "@/lib/ai/providers"
import { referenceImages } from "@/lib/ai/openai"
import type { EditRequest, EditResponse } from "@/lib/ai/types"

export function geminiModel() { return readEnv("GEMINI_IMAGE_MODEL") || "gemini-2.5-flash-image" }

export function geminiEndpoint() {
  return `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel()}:generateContent`
}

export function buildGeminiPayload(input: EditRequest) {
  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
    { text: input.prompt },
    { inlineData: { mimeType: "image/jpeg", data: input.image.toString("base64") } },
  ]
  if (input.maskPng) {
    parts.push({ text: "The next PNG is the edit mask. Apply the requested change inside its editable region and preserve the rest of the photo." }, { inlineData: { mimeType: "image/png", data: input.maskPng.toString("base64") } })
  }
  for (const reference of referenceImages(input)) {
    parts.push(
      {
        text: "The next image is a catalog part to install. Match its shape. Do not copy its background, crop, or lighting into the car photo.",
      },
      { inlineData: { mimeType: "image/jpeg", data: reference.toString("base64") } },
    )
  }
  return {
    contents: [{ role: "user", parts }],
    generationConfig: {
      responseModalities: ["IMAGE"],
      imageConfig: {
        imageSize: input.imageSize || "1K",
        aspectRatio: geminiAspectRatio(input.width, input.height),
      },
    },
  }
}

export async function editWithGemini(input: EditRequest): Promise<EditResponse> {
  try {
    return await geminiEdit(input)
  } catch (error) {
    if (!input.imageSize || input.imageSize === "1K" || !/size|invalid|unsupported/i.test(String(error))) throw error
    return geminiEdit({ ...input, imageSize: "1K" })
  }
}

async function geminiEdit(input: EditRequest): Promise<EditResponse> {
  const key = readEnv("GEMINI_API_KEY") || readEnv("GOOGLE_API_KEY")
  if (!key) throw new Error("GEMINI_API_KEY is not set")
  const response = await fetch(geminiEndpoint(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": key,
    },
    signal: AbortSignal.timeout(90_000),
    body: JSON.stringify(buildGeminiPayload(input)),
  })
  const payload = (await response.json()) as {
    error?: { message?: string }
    usageMetadata?: GeminiUsage
    candidates?: Array<{
      content?: {
        parts?: Array<{
          inlineData?: { data?: string }
          inline_data?: { data?: string }
        }>
      }
    }>
  }
  if (!response.ok) {
    throw new Error(payload.error?.message || `Gemini edit failed (${response.status})`)
  }
  const parts = payload.candidates?.[0]?.content?.parts ?? []
  const data = parts.map((part) => part.inlineData?.data || part.inline_data?.data).find(Boolean)
  if (!data) throw new Error("Gemini returned no image")
  const actual = geminiCostFromUsage(payload.usageMetadata).usd
  return {
    image: Buffer.from(data, "base64"),
    provider: "gemini",
    model: geminiModel(),
    estimatedCostUsd: actual ?? estimateCostUsd("gemini", input.width, input.height).usd,
    usage: payload.usageMetadata,
    demo: false,
  }
}
