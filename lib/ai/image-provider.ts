import { editWithOpenAI } from "@/lib/ai/openai"
import { editWithGemini } from "@/lib/ai/gemini"
import { readEnv } from "@/lib/ai/providers"
import type { EditRequest, EditResponse } from "@/lib/ai/types"

export class ImageProvidersUnavailableError extends Error {
  constructor(public readonly openaiError: unknown, public readonly geminiError?: unknown) {
    super("Rendering is temporarily unavailable, you weren't charged")
    this.name = "ImageProvidersUnavailableError"
  }
}

export function isFallbackProviderError(error: unknown) {
  const text = error instanceof Error ? error.message : String(error)
  return /insufficient_quota|credit_balance_exhausted|billing|rate.?limit|\b429\b|\b5\d\d\b|timeout|timed out|abort/i.test(text)
}

export async function editWithProviderFallback(input: EditRequest): Promise<EditResponse> {
  try {
    const result = await editWithOpenAI(input)
    console.info(JSON.stringify({ event: "image_provider_served", provider: result.provider, model: result.model }))
    return result
  } catch (openaiError) {
    if (!isFallbackProviderError(openaiError) || !readEnv("GEMINI_API_KEY")) throw openaiError
    try {
      const result = await editWithGemini(input)
      console.info(JSON.stringify({ event: "image_provider_served", provider: result.provider, model: result.model, fallback: true }))
      return result
    } catch (geminiError) {
      throw new ImageProvidersUnavailableError(openaiError, geminiError)
    }
  }
}
