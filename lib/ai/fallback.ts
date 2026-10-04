import { editWithGemini } from "@/lib/ai/gemini"
import { editWithOpenAI } from "@/lib/ai/openai"
import { readEnv } from "@/lib/ai/providers"
import type { EditRequest, EditResponse } from "@/lib/ai/types"

export class ImageProviderError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, { cause })
    this.name = "ImageProviderError"
  }
}

export function isRetryableProviderError(error: unknown) {
  const text = error instanceof Error ? error.message : String(error)
  return /\((?:429|5\d\d)\)|\b(?:429|50[0-4])\b|server_error|overloaded|unavailable|fetch failed|ECONNRESET|ETIMEDOUT|insufficient_quota|billing|credit|quota|rate.?limit|timeout|timed out|aborterror/i.test(text)
}

export async function editOpenAIWithGeminiFallback(input: EditRequest & { maskPng?: Buffer }): Promise<EditResponse> {
  try {
    const edited = await editWithOpenAI(input)
    console.info(JSON.stringify({ event: "image_provider_served", provider: edited.provider, model: edited.model }))
    return edited
  } catch (openaiError) {
    if (!isRetryableProviderError(openaiError) || !(readEnv("GEMINI_API_KEY") || readEnv("GOOGLE_API_KEY"))) throw openaiError
    console.warn(JSON.stringify({ event: "image_provider_fallback", from: "openai", to: "gemini", message: String(openaiError).slice(0, 240) }))
    try {
      const edited = await editWithGemini(input)
      console.info(JSON.stringify({ event: "image_provider_served", provider: edited.provider, model: edited.model }))
      return edited
    } catch (geminiError) {
      console.warn(JSON.stringify({ event: "image_provider_failed", provider: "gemini", message: String(geminiError).slice(0, 240) }))
      throw new ImageProviderError("OpenAI and Gemini image providers are temporarily unavailable", { openaiError, geminiError })
    }
  }
}
