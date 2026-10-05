import { buildEditPrompt, promptDetail } from "@/lib/prompt"
import { openaiMaskPng } from "@/lib/mask"
import { editGate } from "@/lib/change-gate"
import { wheelReferenceJpeg } from "@/lib/wheel-reference"
import { assessQa, LEAK_OUTSIDE, measureDrift, type Drift } from "@/lib/qa"
import { logCostEvent } from "@/lib/ai/cost-log"
import { compositeChanged, compositeMasked, decorateDisplay, normalizePhoto } from "@/lib/images"
import { stampLogo } from "@/lib/logo-stamp"
import type { LogoTransform } from "@/lib/logo-placement"
import { changedFraction, NoVisibleChangeError, VISIBLE_CHANGE_MIN } from "@/lib/visible"
import { renderOutput } from "@/lib/plans"
import { noteMemory } from "@/lib/render-memory"
import { chooseProvider } from "@/lib/ai/providers"
import { editOpenAIWithGeminiFallback } from "@/lib/ai/fallback"
import { editWithGemini } from "@/lib/ai/gemini"
import { editWithFlux } from "@/lib/ai/flux"
import { editWithDemo } from "@/lib/ai/demo"
import type { Product, RenderOptions } from "@/lib/catalog"
import type { ProviderId } from "@/lib/ai/types"

export type PipelineResult = {
  /** Edit mask used for QA, not sent to the model unless OPENAI_SEND_MASK=1. */
  mask: Uint8Array
  /** Model output before compositing. */
  raw: Buffer
  clean: Buffer
  display: Buffer
  width: number
  height: number
  prompt: string
  provider: ProviderId
  model: string
  demo: boolean
  costUsd: number
  attempts: number
  /** One entry per provider response, including its usage object when the model sent one. */
  calls: Array<{ attempt: number; costUsd: number; usage?: unknown }>
  qa: { inside: number; outside: number; retried: boolean; passed: boolean }
}

export class RenderQualityError extends Error {
  constructor(public readonly reason: "too_little_change" | "identity_leak") {
    super(reason === "identity_leak"
      ? "The generated image changed parts of the vehicle that were not requested."
      : "The generated image did not visibly apply the requested modification.")
    this.name = "RenderQualityError"
  }
}

export async function runEditPipeline(input: {
  image: Buffer
  product: Product
  options: RenderOptions
  priorLabels?: string[]
  watermark: boolean
  /** Paid HD. Free and guest renders stay phone-size medium on the same model. */
  hd?: boolean
  maxEdge?: number
  logo?: { png: Buffer; placement: string; lines: string[]; scale?: number; transform?: LogoTransform }
  provider?: string
  /** Called after every provider call with its billed cost. */
  onCall?: (call: { costUsd: number; usage?: unknown; attempt: number }) => void
  onStage?: (stage: "generating" | "checking" | "applying") => void | Promise<void>
}): Promise<PipelineResult> {
  const output = renderOutput(Boolean(input.hd))
  const normalized = await normalizePhoto(input.image, input.maxEdge ?? output.longEdge)
  noteMemory("masking")
  const gate = await editGate(normalized.jpeg, normalized.width, normalized.height, input.product, input.options)
  const mask = gate.mask
  const referenceImage =
    input.product.category === "wheels" ? await wheelReferenceJpeg(input.product, input.options) : undefined
  const choice = chooseProvider(input.provider)
  if (!choice.ready) {
    throw new Error(`Image provider ${choice.id} is not ready: ${choice.reason}`)
  }
  // SegFormer masks were wrong on real cars (wheels missed, glass on walls, people inside wraps).
  // They stay off the model request unless OPENAI_SEND_MASK=1.
  const sendMask = process.env.OPENAI_SEND_MASK === "1"
  const maskPng = choice.id === "openai" && sendMask ? await openaiMaskPng(mask) : undefined
  const maxAttempts = pipelineAttemptLimit(input.product.category)
  let attempt = 0
  let costUsd = 0
  const calls: PipelineResult["calls"] = []
  let lastPrompt = ""
  let lastImage: Buffer = Buffer.from(normalized.jpeg)
  let lastDrift = { inside: 0, outside: 0 }
  let provider: ProviderId = choice.id
  let model = choice.model
  let demo = choice.demo
  let leak = false
  let passed = false
  let failureReason: "too_little_change" | "identity_leak" = "too_little_change"

  while (attempt < maxAttempts) {
    attempt += 1
    lastPrompt = buildEditPrompt({
      product: input.product,
      options: input.options,
      priorLabels: input.priorLabels,
      stricter: attempt > 1,
      leak,
      masked: Boolean(maskPng),
      reference: Boolean(referenceImage),
      logoReference: Boolean(input.logo),
    })
    if (input.product.category === "stance" || input.product.category === "wheels") {
      console.log(JSON.stringify({ event: "render_prompt", category: input.product.category, productId: input.product.id, promptLength: lastPrompt.length, promptPreview: promptDetail(lastPrompt).slice(0, 300) }))
    }
    const references = [referenceImage, input.logo?.png].filter((item): item is Buffer => Boolean(item))
    const request = {
      image: normalized.jpeg,
      width: normalized.width,
      height: normalized.height,
      prompt: lastPrompt,
      references: references.length ? references : undefined,
      quality: output.quality,
      longEdge: output.longEdge,
      imageSize: output.geminiSize,
    }
    await input.onStage?.("generating")
    noteMemory("generating")
    const edited =
      choice.id === "openai"
        ? await editOpenAIWithGeminiFallback({ ...request, maskPng })
        : choice.id === "gemini"
          ? await editWithGemini(request)
          : choice.id === "flux"
            ? await editWithFlux(request)
            : await editWithDemo({
                ...request,
                product: input.product,
                options: input.options,
              })
    provider = edited.provider
    model = edited.model
    demo = edited.demo
    costUsd += edited.estimatedCostUsd
    calls.push({ attempt, costUsd: edited.estimatedCostUsd, usage: edited.usage })
    input.onCall?.({ costUsd: edited.estimatedCostUsd, usage: edited.usage, attempt })
    lastImage = Buffer.from(edited.image)
    await input.onStage?.("checking")
    noteMemory("checking")
    lastDrift = await measureDrift(normalized.jpeg, edited.image, mask)
    let qa = acceptEditQa(lastDrift, input.product.category)
    const needsVisible =
      input.product.category === "tint" ||
      input.product.category === "wrap" ||
      input.product.category === "interior" ||
      input.product.category === "upholstery" ||
      input.product.category === "stance"
    let moved: number | undefined
    if (!qa.ok && needsVisible) {
      moved = await changedFraction(normalized.jpeg, edited.image)
      qa = acceptEditQa(lastDrift, input.product.category, moved)
    }
    leak = lastDrift.outside > (input.product.category === "stance" ? 14 : LEAK_OUTSIDE)
    passed = qa.ok || demo
    if (!qa.ok && !demo) {
      failureReason = qa.reason === "identity_leak" ? "identity_leak" : "too_little_change"
      console.warn(JSON.stringify({ event: "render_qa_failed", category: input.product.category, productId: input.product.id, attempt, inside: lastDrift.inside, outside: lastDrift.outside, changedFraction: moved, reason: qa.reason }))
    }
    if (passed) break
  }

  if (!passed) throw new RenderQualityError(failureReason)

  await input.onStage?.("applying")
  noteMemory("applying")
  const changedMode = process.env.COMPOSITE_MODE
    ? process.env.COMPOSITE_MODE === "changed"
    : !demo && !maskPng
  const glassOrPaint = input.product.category === "tint" || input.product.category === "wrap"
  const cabin = input.product.category === "interior" || input.product.category === "upholstery"
  let clean = changedMode
    ? (await compositeChanged(normalized.jpeg, lastImage, {
        ...(gate.limit ? { limit: gate.limit } : {}),
        ...(input.product.category === "tint" || input.product.category === "stance" ? { threshold: 8 } : {}),
      })).image
    : await compositeMasked(normalized.jpeg, lastImage, mask)
  if ((glassOrPaint || cabin) && changedMode && (await changedFraction(normalized.jpeg, clean)) < VISIBLE_CHANGE_MIN) {
    const open = await compositeChanged(normalized.jpeg, lastImage, input.product.category === "tint" ? { threshold: 8 } : {})
    if (open.changedFraction >= VISIBLE_CHANGE_MIN) clean = open.image
  }
  if (input.logo) {
    clean = await stampLogo(clean, {
      logo: input.logo.png,
      placement: input.logo.placement,
      lines: input.logo.lines,
      scale: input.logo.scale,
      transform: input.logo.transform,
    })
  }
  if ((await changedFraction(normalized.jpeg, clean)) < VISIBLE_CHANGE_MIN) {
    throw new NoVisibleChangeError()
  }
  const display = await decorateDisplay(clean, { watermark: input.watermark, demo })
  return {
    mask: mask.edit,
    raw: lastImage,
    clean,
    display,
    width: normalized.width,
    height: normalized.height,
    prompt: lastPrompt,
    provider,
    model,
    demo,
    costUsd: Number(costUsd.toFixed(4)),
    attempts: attempt,
    calls,
    qa: { ...lastDrift, retried: attempt > 1, passed: true },
  }
}

/** Audio stays one attempt. Seats, wheels, dash, and trim get a second pass when the first is too faint. */
export function pipelineAttemptLimit(category: string) {
  if (category === "audio") return 1
  if (category === "interior" || category === "upholstery") return 2
  return Math.max(1, Number(process.env.PIPELINE_MAX_ATTEMPTS || 2))
}

/**
 * Steering and ambient edits often move fewer than 4 gray levels.
 * That is still a real edit. Identity leak stays a failure, and it does not buy another attempt.
 */
export function acceptEditQa(drift: Drift, category: string, visibleFraction?: number) {
  const qa = assessQa(drift)
  if (qa.ok) return qa
  if (category === "audio" && qa.reason === "too_little_change") {
    return { ok: true as const, reason: null }
  }
  // A cabin edit has to move the photo. A mask that barely overlaps still counts when the image changed.
  if ((category === "interior" || category === "upholstery") && qa.reason === "too_little_change" && (visibleFraction ?? 0) >= 0.012) {
    return { ok: true as const, reason: null }
  }
  // A stance edit reveals pixels outside the old vehicle mask. Allow modest outside drift only when the image visibly moved.
  if (category === "stance" && (visibleFraction ?? 0) >= 0.01 && drift.outside <= 14) {
    return { ok: true as const, reason: null }
  }
  // A tint or wrap mask can miss an SUV's glass or panels. Keep the edit when the photo itself changed.
  if ((category === "tint" || category === "wrap") && qa.reason === "too_little_change" && (visibleFraction ?? 0) >= 0.008) {
    return { ok: true as const, reason: null }
  }
  return qa
}

export function logRenderCost(entry: Record<string, unknown>) {
  logCostEvent("render_cost", entry)
}
