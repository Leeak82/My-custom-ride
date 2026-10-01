import { execSync } from "node:child_process"
import fs from "node:fs"
import { config } from "dotenv"
import { applyDatabaseEnv } from "./database-url.mjs"

config()
const applied = await applyDatabaseEnv({ testMode: false })
if (applied.problem) {
  console.error(applied.problem)
  process.exit(1)
}

fs.mkdirSync("data", { recursive: true })
execSync("npx prisma generate", { stdio: "inherit" })
execSync("npx prisma db push --skip-generate", { stdio: "inherit" })
