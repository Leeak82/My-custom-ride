/**
 * Real-provider eval. Writes original, raw model output, and the composite.
 * Usage: tsx --tsconfig tsconfig.json scripts/eval-real.ts [jobs.json] [outDir] [provider]
 * jobs.json is either an array or { "jobs": [...] }.
 * Each job: { "id", "photo", "product" | "productId", "options"? }
 * Provider defaults to auto, which is demo when no image key is set.
 */
import fs from "fs"
import path from "path"
import { getProduct, normalizeOptions } from "../lib/catalog"
import { runEditPipeline } from "../lib/ai/pipeline"
import { normalizePhoto } from "../lib/images"

type Job = {
  id: string
  photo: string
  product?: string
  productId?: string
  options?: Record<string, string>
  priorLabels?: string[]
}

async function main() {
  const [jobsFile = "evals/jobs.json", outDir = "evals/out/real", provider = process.env.IMAGE_PROVIDER || "auto"] = process.argv.slice(2)
  const parsed = JSON.parse(fs.readFileSync(jobsFile, "utf8")) as Job[] | { jobs: Job[] }
  const jobs = Array.isArray(parsed) ? parsed : parsed.jobs
  if (!jobs?.length) throw new Error(`${jobsFile} has no jobs`)
  const only = process.env.ONLY?.split(",").filter(Boolean)
  const queue = jobs.filter((job) => !only?.length || only.includes(job.id))
  fs.mkdirSync(outDir, { recursive: true })
  const reportPath = path.join(outDir, "report.json")
  const previous: Array<Record<string, unknown>> = fs.existsSync(reportPath)
    ? JSON.parse(fs.readFileSync(reportPath, "utf8"))
    : []
  const conc = Number(process.env.CONC || 2)
  let index = 0
  const out: Array<Record<string, unknown>> = []

  async function run(job: Job) {
    const productId = job.product || job.productId
    const product = productId ? getProduct(productId) : undefined
    if (!product) throw new Error(`unknown product ${productId}`)
    const photoPath = fs.existsSync(job.photo) ? job.photo : path.join("evals/photos", job.photo)
    const started = Date.now()
    try {
      const bytes = fs.readFileSync(photoPath)
      const result = await runEditPipeline({
        image: bytes,
        product,
        options: normalizeOptions(product, job.options ?? {}),
        watermark: false,
        provider,
        priorLabels: job.priorLabels,
      })
      const norm = await normalizePhoto(bytes)
      fs.writeFileSync(path.join(outDir, `${job.id}.orig.jpg`), norm.jpeg)
      fs.writeFileSync(path.join(outDir, `${job.id}.raw.jpg`), result.raw)
      fs.writeFileSync(path.join(outDir, `${job.id}.final.jpg`), result.clean)
      const row = {
        id: job.id,
        product: product.id,
        options: job.options ?? {},
        provider: result.provider,
        model: result.model,
        demo: result.demo,
        note: result.demo ? "demo — no live image key in this run" : "live model output",
        ms: Date.now() - started,
        costUsd: result.costUsd,
        attempts: result.attempts,
        qa: result.qa,
        prompt: result.prompt,
      }
      console.log(JSON.stringify({ id: job.id, provider: result.provider, demo: result.demo, ms: row.ms, costUsd: result.costUsd, qa: result.qa }))
      return row
    } catch (error) {
      const row = {
        id: job.id,
        product: productId,
        error: error instanceof Error ? error.message : String(error),
        ms: Date.now() - started,
      }
      console.log(JSON.stringify(row))
      return row
    }
  }

  await Promise.all(
    Array.from({ length: Math.max(1, conc) }, async () => {
      while (index < queue.length) {
        const job = queue[index]
        index += 1
        out.push(await run(job))
      }
    }),
  )
  const merged = (Array.isArray(previous) ? previous : []).filter((row) => !out.some((next) => next.id === row.id)).concat(out)
  fs.writeFileSync(reportPath, JSON.stringify(merged, null, 2))
  const total = out.reduce((sum, row) => sum + (Number(row.costUsd) || 0), 0)
  const live = out.some((row) => row.demo === false)
  console.log(`done ${out.length} jobs, total $${total.toFixed(4)}${live ? "" : " (demo only — pass gemini or openai when a key is set)"}`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
