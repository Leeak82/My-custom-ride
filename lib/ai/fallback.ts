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

/** Out of credits / quota / billing: retrying the same account cannot help, so go straight to the fallback. */
export function isProviderCreditError(error: unknown) {
  const text = error instanceof Error ? error.message : String(error)
  return /insufficient_quota|billing|credits? remaining|no credits|quota/i.test(text)
}

/** Timeouts, 5xx, rate limits and dropped connections. One immediate retry on the same provider is worth it. */
export function isTransientProviderError(error: unknown) {
  if (isProviderCreditError(error)) return false
  const name = error instanceof Error ? error.name : ""
  if (name === "TimeoutError" || name === "AbortError") return true
  return isRetryableProviderError(error)
}

export async function editOpenAIWithGeminiFallback(input: EditRequest & { maskPng?: Buffer }): Promise<EditResponse> {
  try {
    let edited: EditResponse
    try {
      edited = await editWithOpenAI(input)
    } catch (firstError) {
      if (!isTransientProviderError(firstError)) throw firstError
      console.warn(JSON.stringify({ event: "image_provider_retry", provider: "openai", message: String(firstError).slice(0, 240) }))
      edited = await editWithOpenAI(input)
    }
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
