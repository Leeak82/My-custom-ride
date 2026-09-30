import fs from "fs"
import path from "path"
import { getProduct, normalizeOptions } from "@/lib/catalog"
import { chooseProvider, keysPresent, type ProviderChoice } from "@/lib/ai/providers"
import { runEditPipeline } from "@/lib/ai/pipeline"

export type HarnessPlan = {
  photos: string[]
  providers: ProviderChoice[]
  productId: string
  skipped: Array<{ id: string; reason: string }>
}

const DEFAULT_PRODUCT = "rays-te37"

export function planHarness(input: {
  photoDir: string
  providers?: string[]
  productId?: string
}): HarnessPlan {
  const photos = fs
    .readdirSync(input.photoDir)
    .filter((name) => /\.(jpe?g|png|webp)$/i.test(name))
    .map((name) => path.join(input.photoDir, name))
    .sort()
  const requested = input.providers?.length
    ? input.providers
    : (["openai", "gemini", "flux", "demo"] as const).filter((id) => id === "demo" || keysPresent()[id])
  const providers: ProviderChoice[] = []
  const skipped: HarnessPlan["skipped"] = []
  for (const name of requested) {
    const choice = chooseProvider(name)
    if (!choice.ready) skipped.push({ id: choice.id, reason: choice.reason })
    else providers.push(choice)
  }
  return { photos, providers, productId: input.productId || DEFAULT_PRODUCT, skipped }
}

export async function runHarness(input: {
  photoDir: string
  outDir: string
  providers?: string[]
  productId?: string
}) {
  const plan = planHarness(input)
  const product = getProduct(plan.productId)
  if (!product) throw new Error(`Unknown product ${plan.productId}`)
  const options = normalizeOptions(product, { finish: product.finishes?.[0], size: product.sizes?.[0] })
  fs.mkdirSync(input.outDir, { recursive: true })
  const rows: Array<Record<string, unknown>> = []

  for (const photo of plan.photos) {
    const bytes = fs.readFileSync(photo)
    const base = path.parse(photo).name
    for (const provider of plan.providers) {
      const started = Date.now()
      try {
        const result = await runEditPipeline({
          image: bytes,
          product,
          options,
          watermark: false,
          provider: provider.id,
        })
        const file = path.join(input.outDir, provider.id, `${base}.jpg`)
        fs.mkdirSync(path.dirname(file), { recursive: true })
        fs.writeFileSync(file, result.display)
        rows.push({
          photo: base,
          provider: result.provider,
          model: result.model,
          demo: result.demo,
          ms: Date.now() - started,
          costUsd: result.costUsd,
          attempts: result.attempts,
          qaInside: Number(result.qa.inside.toFixed(2)),
          qaOutside: Number(result.qa.outside.toFixed(2)),
          passed: result.qa.passed,
          output: file,
          error: null,
        })
      } catch (error) {
        rows.push({
          photo: base,
          provider: provider.id,
          model: provider.model,
          demo: provider.demo,
          ms: Date.now() - started,
          costUsd: 0,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }
  }

  const report = {
    productId: plan.productId,
    options,
    skipped: plan.skipped,
    rows,
    at: new Date().toISOString(),
  }
  fs.writeFileSync(path.join(input.outDir, "report.json"), JSON.stringify(report, null, 2))
  return report
}
