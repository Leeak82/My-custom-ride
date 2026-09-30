import type { ProviderId } from "@/lib/ai/types"

/**
 * Estimates for logs, not invoices.
 * gpt-image-2 medium output examples (2026): ~$0.053 square, ~$0.041 landscape,
 * plus image-input tokens on an edit. Gemini 3.1 Flash Image is $0.067 at 1K.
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
