import type { ProviderId } from "@/lib/ai/types"

/** Ratios accepted by Gemini imageConfig.aspectRatio. */
const GEMINI_ASPECTS: Array<[string, number]> = [
  ["1:1", 1],
  ["2:3", 2 / 3],
  ["3:2", 3 / 2],
  ["3:4", 3 / 4],
  ["4:3", 4 / 3],
  ["4:5", 4 / 5],
  ["5:4", 5 / 4],
  ["9:16", 9 / 16],
  ["16:9", 16 / 9],
  ["21:9", 21 / 9],
]

/** Closest supported ratio so a landscape photo is not returned as a square. */
export function geminiAspectRatio(width: number, height: number) {
  const ratio = width / Math.max(1, height)
  let best = "1:1"
  let bestScore = Number.POSITIVE_INFINITY
  for (const [label, value] of GEMINI_ASPECTS) {
    const score = Math.abs(Math.log(ratio) - Math.log(value))
    if (score < bestScore) {
      best = label
      bestScore = score
    }
  }
  return best
}

export type GeminiUsage = {
  promptTokenCount?: number
  candidatesTokenCount?: number
  candidatesTokensDetails?: Array<{ modality?: string; tokenCount?: number }>
}

/**
 * Input is Gemini Flash’s $0.30 / 1M tokens.
 * Image output is priced so ~1,290 image tokens match the $0.067 1K list price.
 */
const GEMINI_INPUT_PER_M = 0.3
const GEMINI_IMAGE_OUTPUT_PER_M = 51.94

export function geminiCostFromUsage(usage?: GeminiUsage | null) {
  const inputTokens = usage?.promptTokenCount ?? 0
  const imageTokens =
    usage?.candidatesTokensDetails?.find((detail) => detail.modality === "IMAGE")?.tokenCount ??
    usage?.candidatesTokenCount ??
    0
  if (!usage || (inputTokens <= 0 && imageTokens <= 0)) {
    return {
      usd: 0.067,
      note: "gemini-3.1-flash-image 1K list price; response had no usage metadata",
    }
  }
  const usd = (inputTokens * GEMINI_INPUT_PER_M + imageTokens * GEMINI_IMAGE_OUTPUT_PER_M) / 1_000_000
  return {
    usd: Number(usd.toFixed(4)),
    note: `usage metadata: ${inputTokens} input tokens, ${imageTokens} image output tokens`,
  }
}

/**
 * Estimates for logs, not invoices.
 * gpt-image-2 medium output examples (2026): ~$0.053 square, ~$0.041 landscape,
 * plus image-input tokens on an edit. Gemini 3.1 Flash Image is $0.067 at 1K
 * when the response omits usage metadata.
 * FLUX.1 Kontext [pro] is $0.04 on fal and Replicate.
 */
export function estimateCostUsd(provider: ProviderId, width: number, height: number) {
  if (provider === "demo") {
    return { usd: 0, note: "demo mode, no provider call" }
  }
  if (provider === "gemini") {
    return { usd: 0.067, note: "gemini-3.1-flash-image at 1K, list price Sep 2026" }
  }
  if (provider === "flux") {
    return { usd: 0.04, note: "FLUX.1 Kontext pro, fal/Replicate list price" }
  }
  const landscape = width / height > 1.15 || height / width > 1.15
  const output = landscape ? 0.041 : 0.053
  const inputAllowance = 0.02
  return {
    usd: Number((output + inputAllowance).toFixed(3)),
    note: "gpt-image-2 medium output example plus an estimated image-input allowance",
  }
}

export function openaiSize(width: number, height: number) {
  const ratio = width / height
  if (ratio > 1.15) return "1536x1024"
  if (ratio < 0.87) return "1024x1536"
  return "1024x1024"
}
