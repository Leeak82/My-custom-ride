import { estimateCostUsd } from "@/lib/ai/cost"
import { fluxTransport, readEnv } from "@/lib/ai/providers"
import type { EditRequest, EditResponse } from "@/lib/ai/types"

export async function editWithFlux(input: EditRequest): Promise<EditResponse> {
  const transport = fluxTransport()
  if (transport === "fal") return editFal(input)
  if (transport === "replicate") return editReplicate(input)
  throw new Error("Set FAL_KEY or REPLICATE_API_TOKEN")
}

async function editFal(input: EditRequest): Promise<EditResponse> {
  const response = await fetch("https://fal.run/fal-ai/flux-pro/kontext", {
    method: "POST",
    headers: {
      Authorization: `Key ${readEnv("FAL_KEY")}`,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(90_000),
    body: JSON.stringify({
      prompt: fluxPrompt(input),
      image_url: `data:image/jpeg;base64,${input.image.toString("base64")}`,
      output_format: "jpeg",
      guidance_scale: 4.5,
      num_images: 1,
      enhance_prompt: false,
    }),
  })
  const payload = (await response.json()) as {
    detail?: string
    images?: Array<{ url?: string }>
  }
  if (!response.ok || !payload.images?.[0]?.url) {
    throw new Error(payload.detail || `fal Kontext failed (${response.status})`)
  }
  const image = Buffer.from(await (await fetch(payload.images[0].url)).arrayBuffer())
  return {
    image,
    provider: "flux",
    model: "fal-ai/flux-pro/kontext",
    estimatedCostUsd: estimateCostUsd("flux", input.width, input.height).usd,
    demo: false,
  }
}

async function editReplicate(input: EditRequest): Promise<EditResponse> {
  const token = readEnv("REPLICATE_API_TOKEN")
  const created = await fetch(
    "https://api.replicate.com/v1/models/black-forest-labs/flux-kontext-pro/predictions",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Prefer: "wait=60",
      },
      signal: AbortSignal.timeout(90_000),
      body: JSON.stringify({
        input: {
          prompt: fluxPrompt(input),
          input_image: `data:image/jpeg;base64,${input.image.toString("base64")}`,
          output_format: "jpg",
        },
      }),
    },
  )
  let payload = (await created.json()) as {
    status?: string
    error?: string
    output?: string | string[]
    urls?: { get?: string }
  }
  if (!created.ok) throw new Error(payload.error || `Replicate failed (${created.status})`)
  const deadline = Date.now() + 90_000
  while (payload.status && payload.status !== "succeeded" && payload.status !== "failed" && payload.urls?.get) {
    if (Date.now() > deadline) throw new Error("Replicate timed out")
    await new Promise((resolve) => setTimeout(resolve, 1500))
    const poll = await fetch(payload.urls.get, { headers: { Authorization: `Bearer ${token}` } })
    payload = (await poll.json()) as typeof payload
  }
  if (payload.status === "failed") throw new Error(payload.error || "Replicate prediction failed")
  const url = Array.isArray(payload.output) ? payload.output[0] : payload.output
  if (!url) throw new Error("Replicate returned no image")
  const image = Buffer.from(await (await fetch(url)).arrayBuffer())
  return {
    image,
    provider: "flux",
    model: "black-forest-labs/flux-kontext-pro",
    estimatedCostUsd: estimateCostUsd("flux", input.width, input.height).usd,
    demo: false,
  }
}

function fluxPrompt(input: EditRequest) {
  const hasReference = Boolean(input.referenceImage || input.references?.length)
  if (!hasReference) return input.prompt
  return `${input.prompt} This model receives one photo. The catalog wheel face described above is the part to match; do not invent a different spoke layout.`
}
