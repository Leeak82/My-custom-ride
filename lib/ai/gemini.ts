import { estimateCostUsd } from "@/lib/ai/cost"
import type { EditRequest, EditResponse } from "@/lib/ai/types"

const MODEL = "gemini-3.1-flash-image"

export async function editWithGemini(input: EditRequest): Promise<EditResponse> {
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY
  if (!key) throw new Error("GEMINI_API_KEY is not set")
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${key}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(90_000),
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              { text: input.prompt },
              { inlineData: { mimeType: "image/jpeg", data: input.image.toString("base64") } },
            ],
          },
        ],
        generationConfig: {
          responseModalities: ["IMAGE"],
          imageConfig: { imageSize: "1K" },
        },
      }),
    },
  )
  const payload = (await response.json()) as {
    error?: { message?: string }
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
  const cost = estimateCostUsd("gemini", input.width, input.height)
  return {
    image: Buffer.from(data, "base64"),
    provider: "gemini",
    model: MODEL,
    estimatedCostUsd: cost.usd,
    demo: false,
  }
}
