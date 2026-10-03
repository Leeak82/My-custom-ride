import { estimateCostUsd } from "@/lib/ai/cost"
import { readEnv } from "@/lib/ai/providers"
import type { EditRequest, EditResponse } from "@/lib/ai/types"

/**
 * gpt-image-2.5-sunburst is OpenAI's current edit model (2026-09-08).
 * gpt-image-2 remains supported. Override with OPENAI_IMAGE_MODEL.
 * gpt-image-2 and 2.5 apply high input fidelity on their own and reject `input_fidelity`.
 * Only gpt-image-1 / 1.5 accept that field.
 */
export function openaiModel() {
  return readEnv("OPENAI_IMAGE_MODEL") || "gpt-image-2.5-sunburst"
}

export function shouldRetryOpenAIWithoutMask(error: unknown, hasMask: boolean) {
  if (!hasMask) return false
  return !/quota|billing|rate limit|insufficient/i.test(String(error))
}

export async function editWithOpenAI(input: EditRequest): Promise<EditResponse> {
  const key = readEnv("OPENAI_API_KEY")
  if (!key) throw new Error("OPENAI_API_KEY is not set")
  const requested = input.quality || readEnv("IMAGE_QUALITY")
  const quality = ["low", "medium", "high", "xhigh", "max"].includes(requested) ? requested : "high"
  try {
    return await request(input, key, quality, true)
  } catch (error) {
    if (!shouldRetryOpenAIWithoutMask(error, Boolean(input.maskPng))) throw error
    console.warn(JSON.stringify({ event: "openai_mask_retry", message: String(error).slice(0, 300) }))
    return request(input, key, quality, false)
  }
}

/** Exact frame ratio, both edges divisible by 16, long edge ~1536. */
export function openaiEditSize(width: number, height: number, longEdge = 1536) {
  const scale = longEdge / Math.max(width, height)
  const w = Math.max(16, Math.round((width * scale) / 16) * 16)
  const h = Math.max(16, Math.round((height * scale) / 16) * 16)
  return `${w}x${h}`
}

async function request(input: EditRequest, key: string, quality: string, withMask: boolean): Promise<EditResponse> {
  const model = openaiModel()
  const legacy = /^gpt-image-1/.test(model)
  const form = new FormData()
  form.set("model", model)
  form.set("prompt", input.prompt)
  form.set("quality", legacy && !["low", "medium", "high"].includes(quality) ? "high" : quality)
  form.set("size", legacy ? legacySize(input.width, input.height) : openaiEditSize(input.width, input.height, input.longEdge ?? 1536))
  form.set("output_format", "jpeg")
  if (legacy) form.set("input_fidelity", "high")
  form.append("image[]", new Blob([copyBytes(input.image)], { type: "image/jpeg" }), "car.jpg")
  for (const [index, ref] of referenceImages(input).entries()) {
    form.append("image[]", new Blob([copyBytes(ref)], { type: "image/jpeg" }), `reference-${index + 1}.jpg`)
  }
  if (withMask && input.maskPng) {
    form.set("mask", new Blob([copyBytes(input.maskPng)], { type: "image/png" }), "mask.png")
  }
  const response = await fetch("https://api.openai.com/v1/images/edits", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: form,
    signal: AbortSignal.timeout(240_000),
  })
  const payload = (await response.json()) as {
    error?: { message?: string; code?: string; type?: string }
    data?: Array<{ b64_json?: string }>
    usage?: OpenAIUsage
  }
  if (!response.ok || !payload.data?.[0]?.b64_json) {
    const code = payload.error?.code || payload.error?.type
    throw new Error(`${payload.error?.message || `OpenAI edit failed (${response.status})`}${code ? ` [${code}]` : ""}`)
  }
  const actual = openaiUsageCostUsd(payload.usage)
  const encoded = payload.data[0].b64_json
  payload.data[0].b64_json = ""
  return {
    image: Buffer.from(encoded, "base64"),
    provider: "openai",
    model,
    estimatedCostUsd: actual ?? estimateCostUsd("openai", input.width, input.height).usd,
    demo: false,
    usage: payload.usage,
  }
}

type OpenAIUsage = {
  input_tokens?: number
  output_tokens?: number
  input_tokens_details?: { text_tokens?: number; image_tokens?: number; cached_tokens?: number }
  output_tokens_details?: { text_tokens?: number; image_tokens?: number }
}

/** Token counts from an images response, for logs. Dollars stay in openaiUsageCostUsd. */
export function openaiUsageTokens(usage?: unknown) {
  if (!usage || typeof usage !== "object") return null
  const row = usage as OpenAIUsage
  if (row.input_tokens == null && row.output_tokens == null && !row.input_tokens_details) return null
  const textTokens = row.input_tokens_details?.text_tokens ?? 0
  const imageTokens = row.input_tokens_details?.image_tokens ?? Math.max(0, (row.input_tokens ?? 0) - textTokens)
  return {
    inputTokens: row.input_tokens ?? textTokens + imageTokens,
    textTokens,
    imageTokens,
    outputTokens: row.output_tokens ?? 0,
    outputImageTokens: row.output_tokens_details?.image_tokens ?? null,
    outputTextTokens: row.output_tokens_details?.text_tokens ?? null,
  }
}

/** Text in $5/M, image in $8/M, image out $30/M (gpt-image-2 / 2.5 list, Sep 2026). */
export function openaiUsageCostUsd(usage?: OpenAIUsage) {
  if (!usage) return null
  const text = usage.input_tokens_details?.text_tokens ?? 0
  const image = usage.input_tokens_details?.image_tokens ?? Math.max(0, (usage.input_tokens ?? 0) - text)
  const out = usage.output_tokens ?? 0
  return Number(((text * 5 + image * 8 + out * 30) / 1_000_000).toFixed(5))
}

function legacySize(width: number, height: number) {
  const ratio = width / height
  if (ratio > 1.15) return "1536x1024"
  if (ratio < 0.87) return "1024x1536"
  return "1024x1024"
}

export function referenceImages(input: EditRequest) {
  const images = [...(input.references ?? [])]
  if (input.referenceImage) images.push(input.referenceImage)
  return images
}

function copyBytes(buffer: Buffer) {
  const copy = new Uint8Array(buffer.byteLength)
  copy.set(buffer)
  return copy
}
