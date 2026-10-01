/**
 * Budget-guarded real eval. Sequential. Tracks billed cost from `usage` after every call
 * and refuses to start a job that could push spend over BUDGET_USD.
 * Usage: tsx --tsconfig tsconfig.json scripts/eval-budget.ts <jobs.json> <outDir>
 * Env: BUDGET_USD (default 4.5), LEDGER (default <outDir>/../ledger.json), ONLY=id,id
 */
import fs from "fs"
import path from "path"
import sharp from "sharp"
import { getProduct, normalizeOptions } from "../lib/catalog"
import { runEditPipeline } from "../lib/ai/pipeline"
import { normalizePhoto } from "../lib/images"

type Job = { id: string; photo: string; product: string; options?: Record<string, string> }
type Ledger = { spent: number; calls: Array<Record<string, unknown>> }

async function main() {
  const [jobsFile, outDir] = process.argv.slice(2)
  if (!jobsFile || !outDir) throw new Error("Usage: tsx scripts/eval-budget.ts <jobs.json> <outDir>")
  const budget = Number(process.env.BUDGET_USD || 4.5)
  const ledgerPath = process.env.LEDGER || path.join(path.dirname(outDir), "ledger.json")
  const ledger: Ledger = fs.existsSync(ledgerPath)
    ? JSON.parse(fs.readFileSync(ledgerPath, "utf8"))
    : { spent: 0, calls: [] }
  const save = () => fs.writeFileSync(ledgerPath, JSON.stringify(ledger, null, 2))
  const only = process.env.ONLY?.split(",").filter(Boolean)
  const jobs = (JSON.parse(fs.readFileSync(jobsFile, "utf8")) as Job[]).filter((job) => !only || only.includes(job.id))
  const attempts = Math.max(1, Number(process.env.PIPELINE_MAX_ATTEMPTS || 2))
  fs.mkdirSync(outDir, { recursive: true })
  const rows: Array<Record<string, unknown>> = []
  for (const job of jobs) {
    const perCall = Math.max(0.05, ...ledger.calls.map((call) => Number(call.costUsd) || 0))
    const worst = perCall * attempts * 1.2
    if (ledger.spent + worst > budget) {
      console.log(JSON.stringify({ stop: "budget", id: job.id, spent: ledger.spent, worst }))
      break
    }
    const product = getProduct(job.product)
    if (!product) throw new Error(`unknown product ${job.product}`)
    const bytes = fs.readFileSync(job.photo)
    const started = Date.now()
    try {
      const result = await runEditPipeline({
        image: bytes,
        product,
        options: normalizeOptions(product, job.options ?? {}),
        watermark: false,
        provider: "openai",
        onCall: (call) => {
          ledger.spent = Number((ledger.spent + call.costUsd).toFixed(5))
          ledger.calls.push({
            id: job.id,
            out: outDir,
            at: new Date().toISOString(),
            costUsd: call.costUsd,
            usage: call.usage,
            attempt: call.attempt,
            model: process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.5-sunburst",
            quality: process.env.IMAGE_QUALITY || "high",
          })
          save()
          console.log(JSON.stringify({ call: job.id, costUsd: call.costUsd, spent: ledger.spent }))
        },
      })
      const norm = await normalizePhoto(bytes)
      fs.writeFileSync(path.join(outDir, `${job.id}.orig.jpg`), norm.jpeg)
      fs.writeFileSync(path.join(outDir, `${job.id}.raw.jpg`), result.raw)
      fs.writeFileSync(path.join(outDir, `${job.id}.final.jpg`), result.clean)
      await sharp(Buffer.from(result.mask), { raw: { width: result.width, height: result.height, channels: 1 } })
        .png()
        .toFile(path.join(outDir, `${job.id}.mask.png`))
      rows.push({
        id: job.id,
        product: job.product,
        ms: Date.now() - started,
        costUsd: result.costUsd,
        attempts: result.attempts,
        qa: result.qa,
        prompt: result.prompt,
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      rows.push({ id: job.id, error: message })
      console.log(JSON.stringify({ id: job.id, error: message.slice(0, 300) }))
      if (/credit|quota|billing|insufficient/i.test(message)) break
    }
  }
  const reportPath = path.join(outDir, "report.json")
  const previous: Array<Record<string, unknown>> = fs.existsSync(reportPath)
    ? JSON.parse(fs.readFileSync(reportPath, "utf8"))
    : []
  fs.writeFileSync(
    reportPath,
    JSON.stringify(previous.filter((row) => !rows.some((next) => next.id === row.id)).concat(rows), null, 2),
  )
  console.log(JSON.stringify({ done: rows.length, spent: ledger.spent }))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
