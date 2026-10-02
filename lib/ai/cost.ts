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
  thoughtsTokenCount?: number
  totalTokenCount?: number
  candidatesTokensDetails?: Array<{ modality?: string; tokenCount?: number }>
}

/**
 * gemini-3.1-flash-image list price (Sep 2026):
 * input $0.50/M, text and thinking output $3/M, image output $60/M.
 * Returns null when the response has no usage metadata.
 */
export function geminiCostFromUsage(usage?: GeminiUsage | null) {
  if (!usage) return { usd: null as number | null, note: "no usage metadata" }
  const input = usage.promptTokenCount ?? 0
  const imageOut = (usage.candidatesTokensDetails ?? [])
    .filter((detail) => detail.modality === "IMAGE")
    .reduce((sum, detail) => sum + (detail.tokenCount ?? 0), 0)
  const otherOut = (usage.candidatesTokenCount ?? 0) - imageOut + (usage.thoughtsTokenCount ?? 0)
  if (input <= 0 && imageOut <= 0 && (usage.candidatesTokenCount ?? 0) <= 0) {
    return { usd: null as number | null, note: "usage metadata was empty" }
  }
  const usd = Number(((input * 0.5 + Math.max(0, otherOut) * 3 + imageOut * 60) / 1_000_000).toFixed(5))
  return {
    usd,
    note: `usage metadata: ${input} input, ${imageOut} image output, ${Math.max(0, otherOut)} other output`,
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

/**
 * Chat list prices per million tokens (OpenAI, 2025): gpt-4.1-mini $0.40 in / $1.60 out.
 * Returns a null amount when the response has no usage or the model has no listed rate here.
 */
export function chatCostUsd(model: string, usage?: { prompt_tokens?: number; completion_tokens?: number } | null) {
  if (!usage || (usage.prompt_tokens == null && usage.completion_tokens == null)) {
    return { usd: null as number | null, note: "no usage metadata" }
  }
  const rates: Record<string, [number, number]> = {
    "gpt-4.1": [2, 8],
    "gpt-4.1-mini": [0.4, 1.6],
    "gpt-4.1-nano": [0.1, 0.4],
    "gpt-4o-mini": [0.15, 0.6],
  }
  const rate = rates[model]
  const input = usage.prompt_tokens ?? 0
  const output = usage.completion_tokens ?? 0
  if (!rate) return { usd: null as number | null, note: `no list price stored for ${model}; ${input} input, ${output} output` }
  const usd = Number(((input * rate[0] + output * rate[1]) / 1_000_000).toFixed(6))
  return { usd, note: `${model} list price: ${input} input, ${output} output` }
}

/**
 * Published gpt-image-2 output examples for a landscape frame.
 * The live model stays gpt-image-2.5-sunburst, which bills image output at $30/M
 * versus $15/M for gpt-image-2, so a sunburst invoice is about double these
 * examples. The ratio is the quality and size change on the same model.
 * An edit also pays for the prompt and the photo. A retry bills again.
 */
export function freeRenderCostComparison() {
  const before = { quality: "high" as const, longEdge: 1536, outputExampleUsd: 0.165 }
  const after = { quality: "medium" as const, longEdge: 1024, outputExampleUsd: 0.041 }
  return {
    model: "gpt-image-2.5-sunburst",
    before,
    after,
    outputRatio: Number((before.outputExampleUsd / after.outputExampleUsd).toFixed(2)),
  }
}

export function openaiSize(width: number, height: number) {
  const ratio = width / height
  if (ratio > 1.15) return "1536x1024"
  if (ratio < 0.87) return "1024x1536"
  return "1024x1024"
}
