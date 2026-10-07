import { estimateCostUsd } from "@/lib/ai/cost"
import { readOpenAIEditBody, type OpenAIUsage } from "@/lib/ai/openai-body"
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

/** Smallest images/edits frame OpenAI accepts, in pixels. */
export const OPENAI_MIN_PIXELS = 655_360
/** Largest images/edits frame, in pixels. */
export const OPENAI_MAX_PIXELS = 8_294_400
export const OPENAI_MAX_EDGE = 3840

/**
 * Frame for images/edits. Ratio stays inside 1:3..3:1, both edges are multiples of 16,
 * neither edge exceeds 3840, the frame stays within 8,294,400 px, and it scales up to at least 655,360 px.
 */
export function openaiEditSize(width: number, height: number, longEdge = 1536) {
  const minRatio = 1 / 3
  const maxRatio = 3
  let ratio = Math.max(1, width) / Math.max(1, height)
  ratio = Math.min(maxRatio, Math.max(minRatio, ratio))
  const target = Math.min(OPENAI_MAX_EDGE, Math.max(16, longEdge))
  let w = ratio >= 1 ? target : target * ratio
  let h = ratio >= 1 ? target / ratio : target
  const area = w * h
  if (area < OPENAI_MIN_PIXELS) {
    const scale = Math.sqrt(OPENAI_MIN_PIXELS / area)
    w *= scale
    h *= scale
  }
  const grown = w * h
  let scale = 1
  const edge = Math.max(w, h)
  if (edge > OPENAI_MAX_EDGE) scale = Math.min(scale, OPENAI_MAX_EDGE / edge)
  if (grown * scale * scale > OPENAI_MAX_PIXELS) scale = Math.min(scale, Math.sqrt(OPENAI_MAX_PIXELS / grown))
  w *= scale
  h *= scale

  let W = snap16(w)
  let H = snap16(h)
  const shrink = () => {
    if (W / H > maxRatio) W = Math.max(16, Math.floor((H * maxRatio) / 16) * 16)
    if (H / W > maxRatio) H = Math.max(16, Math.floor((W * maxRatio) / 16) * 16)
    if (W > OPENAI_MAX_EDGE) W = OPENAI_MAX_EDGE
    if (H > OPENAI_MAX_EDGE) H = OPENAI_MAX_EDGE
    let guard = 0
    while (W * H > OPENAI_MAX_PIXELS && guard < 500) {
      if (W >= H && W > 16) W -= 16
      else if (H > 16) H -= 16
      else break
      guard += 1
    }
  }
  shrink()
  let guard = 0
  while (W * H < OPENAI_MIN_PIXELS && guard < 500) {
    const preferWidth = W >= H
    if (preferWidth && W + 16 <= OPENAI_MAX_EDGE && (W + 16) / H <= maxRatio && (W + 16) * H <= OPENAI_MAX_PIXELS) W += 16
    else if (!preferWidth && H + 16 <= OPENAI_MAX_EDGE && (H + 16) / W <= maxRatio && W * (H + 16) <= OPENAI_MAX_PIXELS) H += 16
    else if (H + 16 <= OPENAI_MAX_EDGE && W / (H + 16) >= minRatio && W * (H + 16) <= OPENAI_MAX_PIXELS) H += 16
    else if (W + 16 <= OPENAI_MAX_EDGE && (W + 16) / H <= maxRatio && (W + 16) * H <= OPENAI_MAX_PIXELS) W += 16
    else break
    guard += 1
  }
  shrink()
  return `${W}x${H}`
}

function snap16(value: number) {
  return Math.max(16, Math.round(value / 16) * 16)
}

export const OPENAI_INVALID_SIZE =
  "That photo couldn't be rendered at this size. Crop your photo a bit and try again. This render was not charged."

export function openAIInvalidValue(error: unknown) {
  const text = error instanceof Error ? error.message : String(error)
  return /invalid_value/i.test(text)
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
    // Two tries plus a Gemini fallback must fit inside RENDER_DEADLINE_MS.
    signal: AbortSignal.timeout(120_000),
  })
  const payload = await readOpenAIEditBody(response.body)
  if (!response.ok || !payload.image?.byteLength) {
    const code = payload.error?.code || payload.error?.type
    if (code === "invalid_value") throw new Error(`${OPENAI_INVALID_SIZE} [invalid_value]`)
    throw new Error(`${payload.error?.message || `OpenAI edit failed (${response.status})`}${code ? ` [${code}]` : ""}`)
  }
  const actual = openaiUsageCostUsd(payload.usage)
  return {
    image: payload.image,
    provider: "openai",
    model,
    estimatedCostUsd: actual ?? estimateCostUsd("openai", input.width, input.height).usd,
    demo: false,
    usage: payload.usage,
  }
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
