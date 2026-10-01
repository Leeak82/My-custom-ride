import { estimateCostUsd, openaiSize } from "@/lib/ai/cost"
import type { EditRequest, EditResponse } from "@/lib/ai/types"

const MODEL = "gpt-image-2"

export async function editWithOpenAI(input: EditRequest): Promise<EditResponse> {
  const key = process.env.OPENAI_API_KEY
  if (!key) throw new Error("OPENAI_API_KEY is not set")
  const quality = process.env.IMAGE_QUALITY === "high" ? "high" : "medium"
  try {
    return await request(input, key, quality, true)
  } catch (error) {
    if (!input.maskPng) throw error
    console.warn(JSON.stringify({ event: "openai_mask_retry", message: String(error) }))
    return request(input, key, quality, false)
  }
}

async function request(input: EditRequest, key: string, quality: string, withMask: boolean): Promise<EditResponse> {
  const form = new FormData()
  form.set("model", MODEL)
  form.set("prompt", input.prompt)
  form.set("quality", quality)
  form.set("size", openaiSize(input.width, input.height))
  form.set("output_format", "jpeg")
  const car = new Blob([copyBytes(input.image)], { type: "image/jpeg" })
  if (input.referenceImage) {
    form.append("image[]", car, "car.jpg")
    form.append(
      "image[]",
      new Blob([copyBytes(input.referenceImage)], { type: "image/jpeg" }),
      "part.jpg",
    )
  } else {
    form.append("image", car, "car.jpg")
  }
  if (withMask && input.maskPng) {
    form.set("mask", new Blob([copyBytes(input.maskPng)], { type: "image/png" }), "mask.png")
  }
  const response = await fetch("https://api.openai.com/v1/images/edits", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: form,
    signal: AbortSignal.timeout(90_000),
  })
  const payload = (await response.json()) as {
    error?: { message?: string }
    data?: Array<{ b64_json?: string }>
  }
  if (!response.ok || !payload.data?.[0]?.b64_json) {
    throw new Error(payload.error?.message || `OpenAI edit failed (${response.status})`)
  }
  const cost = estimateCostUsd("openai", input.width, input.height)
  if (quality === "high") cost.usd = Number((cost.usd * 4).toFixed(3))
  return {
    image: Buffer.from(payload.data[0].b64_json, "base64"),
    provider: "openai",
    model: MODEL,
    estimatedCostUsd: cost.usd,
    demo: false,
  }
}

function copyBytes(buffer: Buffer) {
  const copy = new Uint8Array(buffer.byteLength)
  copy.set(buffer)
  return copy
}
