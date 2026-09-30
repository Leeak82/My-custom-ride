import { runHarness } from "../lib/ai/harness"

const photoDir = process.argv[2] || "evals/photos"
const outDir = process.argv[3] || "evals/out"
const providers = process.argv[4]?.split(",").filter(Boolean)

async function main() {
  const report = await runHarness({ photoDir, outDir, providers, productId: process.env.AB_PRODUCT || "rays-te37" })
  console.log("")
  console.log("provider".padEnd(12), "photo".padEnd(16), "ms".padEnd(8), "cost", "qa in/out", "note")
  for (const row of report.rows) {
    const note = row.error ? String(row.error) : row.demo ? "demo" : "live"
    console.log(
      String(row.provider).padEnd(12),
      String(row.photo).padEnd(16),
      String(row.ms).padEnd(8),
      String(row.costUsd ?? 0).padEnd(6),
      row.qaInside != null ? `${row.qaInside}/${row.qaOutside}` : "-",
      note,
    )
  }
  if (report.skipped.length) {
    console.log("skipped", report.skipped)
  }
  console.log(`wrote ${outDir}/report.json`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
