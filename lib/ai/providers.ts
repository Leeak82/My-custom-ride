import type { ProviderId } from "@/lib/ai/types"

export type ProviderChoice = {
  id: ProviderId
  model: string
  demo: boolean
  ready: boolean
  reason: string
}

function openaiModelName() {
  return process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.5-sunburst"
}

const MODELS: Record<Exclude<ProviderId, "openai">, string> = {
  gemini: "gemini-3.1-flash-image",
  flux: "fal-ai/flux-pro/kontext",
  demo: "stillframe-demo",
}

export function keysPresent() {
  return {
    openai: Boolean(process.env.OPENAI_API_KEY),
    gemini: Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY),
    flux: Boolean(process.env.FAL_KEY || process.env.REPLICATE_API_TOKEN),
    demo: true,
  }
}

export function fluxTransport() {
  if (process.env.FAL_KEY) return "fal" as const
  if (process.env.REPLICATE_API_TOKEN) return "replicate" as const
  return null
}

/**
 * Default is gpt-image-2.5-sunburst. Override with OPENAI_IMAGE_MODEL.
 * FLUX Kontext is the in-context fallback. Gemini 3.1 Flash Image is current.
 * gemini-2.5-flash-image is retired and is not used.
 */
export function chooseProvider(forced?: string): ProviderChoice {
  const requested = (forced || process.env.IMAGE_PROVIDER || "auto").toLowerCase()
  const keys = keysPresent()
  const modelFor = (id: ProviderId) => {
    if (id === "openai") return openaiModelName()
    if (id === "flux" && fluxTransport() === "replicate") return "black-forest-labs/flux-kontext-pro"
    return MODELS[id]
  }
  if (requested === "demo") {
    return { id: "demo", model: MODELS.demo, demo: true, ready: true, reason: "IMAGE_PROVIDER=demo" }
  }
  if (requested === "openai" || requested === "gemini" || requested === "flux") {
    const id = requested
    return {
      id,
      model: modelFor(id),
      demo: false,
      ready: keys[id],
      reason: keys[id] ? `forced ${id}` : `missing key for ${id}`,
    }
  }
  if (keys.openai) {
    return { id: "openai", model: openaiModelName(), demo: false, ready: true, reason: "auto: gpt-image-2.5-sunburst" }
  }
  if (keys.flux) {
    return {
      id: "flux",
      model: fluxTransport() === "replicate" ? "black-forest-labs/flux-kontext-pro" : MODELS.flux,
      demo: false,
      ready: true,
      reason: "auto: FLUX Kontext",
    }
  }
  if (keys.gemini) {
    return { id: "gemini", model: MODELS.gemini, demo: false, ready: true, reason: "auto: Gemini 3.1 Flash Image" }
  }
  return { id: "demo", model: MODELS.demo, demo: true, ready: true, reason: "no image API key" }
}
