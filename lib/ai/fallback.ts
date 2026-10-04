import { editWithGemini } from "@/lib/ai/gemini"
import { editWithOpenAI } from "@/lib/ai/openai"
import { readEnv } from "@/lib/ai/providers"
import type { EditRequest, EditResponse } from "@/lib/ai/types"

export class ImageProviderError extends Error {
  constructor(message: string, public readonly cause?: unknown) {
    super(message)
    this.name = "ImageProviderError"
  }
}

export function isRetryableProviderError(error: unknown) {
  const text = error instanceof Error ? error.message : String(error)
  return /insufficient_quota|credit_balance_exhausted|billing|rate.?limit|\b429\b|\b5\d\d\b|timeout|timed out|aborterror/i.test(text)
}

export async function editOpenAIWithGeminiFallback(input: EditRequest & { maskPng?: Buffer }): Promise<EditResponse> {
  try {
    const edited = await editWithOpenAI(input)
    console.info(JSON.stringify({ event: "image_provider_served", provider: edited.provider, model: edited.model }))
    return edited
  } catch (openaiError) {
    if (!isRetryableProviderError(openaiError) || !readEnv("GEMINI_API_KEY")) throw openaiError
    console.warn(JSON.stringify({ event: "image_provider_fallback", from: "openai", to: "gemini", message: String(openaiError).slice(0, 240) }))
    try {
      const edited = await editWithGemini(input)
      console.info(JSON.stringify({ event: "image_provider_served", provider: edited.provider, model: edited.model }))
      return edited
    } catch (geminiError) {
      throw new ImageProviderError("OpenAI and Gemini image providers are temporarily unavailable", { openaiError, geminiError })
    }
  }
}
