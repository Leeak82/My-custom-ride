import fs from "fs"
import path from "path"
import sharp from "sharp"
import { getProduct, normalizeOptions } from "../lib/catalog"
import { runEditPipeline } from "../lib/ai/pipeline"

type Job = {
  id: string
  photo: string
  productId: string
  options?: { finish?: string; size?: string; film?: string }
}

async function main() {
  const jobsPath = process.argv[2] || "evals/jobs.json"
  const outDir = process.argv[3] || "evals/out/real"
  const file = JSON.parse(fs.readFileSync(jobsPath, "utf8")) as { jobs: Job[] }
  if (!file.jobs?.length) throw new Error(`${jobsPath} has no jobs`)
  fs.mkdirSync(outDir, { recursive: true })
  const rows: Array<Record<string, unknown>> = []

  for (const job of file.jobs) {
    const product = getProduct(job.productId)
    if (!product) throw new Error(`Unknown product ${job.productId}`)
    const photoPath = path.join("evals/photos", job.photo)
    const started = Date.now()
    const result = await runEditPipeline({
      image: fs.readFileSync(photoPath),
      product,
      options: normalizeOptions(product, job.options || {}),
      watermark: false,
    })
    const dir = path.join(outDir, job.id)
    fs.mkdirSync(dir, { recursive: true })
    const raw = await sharp(result.raw).jpeg({ quality: 90 }).toBuffer()
    fs.writeFileSync(path.join(dir, "raw.jpg"), raw)
    fs.writeFileSync(path.join(dir, "clean.jpg"), result.clean)
    fs.writeFileSync(path.join(dir, "display.jpg"), result.display)
    const row = {
      id: job.id,
      photo: job.photo,
      productId: job.productId,
      provider: result.provider,
      model: result.model,
      demo: result.demo,
      note: result.demo ? "demo — no live image key in this run" : "live model output",
      width: result.width,
      height: result.height,
      aspect: Number((result.width / result.height).toFixed(4)),
      costUsd: result.costUsd,
      attempts: result.attempts,
      ms: Date.now() - started,
      qaInside: Number(result.qa.inside.toFixed(2)),
      qaOutside: Number(result.qa.outside.toFixed(2)),
      passed: result.qa.passed,
      retried: result.qa.retried,
    }
    rows.push(row)
    console.log(
      job.id.padEnd(22),
      result.provider.padEnd(8),
      result.demo ? "demo" : "live",
      `${result.width}x${result.height}`,
      `in ${row.qaInside} out ${row.qaOutside}`,
      `$${result.costUsd}`,
    )
  }

  const report = { at: new Date().toISOString(), jobs: jobsPath, rows }
  fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify(report, null, 2))
  const live = rows.some((row) => row.demo === false)
  console.log(`wrote ${path.join(outDir, "report.json")}${live ? "" : " (demo only — set an image key for a real render)"}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
