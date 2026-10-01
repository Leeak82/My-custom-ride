/** Offline: build change-gated composites from an eval dir (<id>.orig.jpg + <id>.raw.jpg). */
import fs from "fs"
import path from "path"
import { compositeChanged } from "../lib/images"

async function main() {
  const dir = process.argv[2]
  if (!dir) throw new Error("Usage: tsx scripts/composite-changed.ts <eval-dir>")
  for (const file of fs.readdirSync(dir).filter((name) => name.endsWith(".raw.jpg"))) {
    const id = file.replace(/\.raw\.jpg$/, "")
    const result = await compositeChanged(
      fs.readFileSync(path.join(dir, `${id}.orig.jpg`)),
      fs.readFileSync(path.join(dir, file)),
    )
    fs.writeFileSync(path.join(dir, `${id}.gated.jpg`), result.image)
    console.log(id, "changed", result.changedFraction.toFixed(3))
  }
}

main()
