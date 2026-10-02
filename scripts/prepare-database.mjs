import { spawnSync } from "node:child_process"
import { config } from "dotenv"
import { applyDatabaseEnv } from "./database-url.mjs"

config()

const testMode = process.argv.includes("--test")
const mode = testMode
  ? "test"
  : process.argv.includes("--build")
    ? "build"
    : process.argv.includes("--dev")
      ? "dev"
      : process.argv.includes("--deploy")
        ? "deploy"
        : process.argv.includes("--migrate")
          ? "migrate"
          : ""
const commands = {
  test: "prisma generate && vitest run",
  build: "prisma generate && rm -rf .next && next build",
  dev: "node scripts/prepare.mjs && next dev -H 0.0.0.0 -p 43123",
  deploy: "prisma db push --skip-generate",
  migrate: "prisma migrate deploy",
}
const applied = await applyDatabaseEnv({ testMode })
if (applied.problem) {
  console.error(applied.problem)
  process.exit(1)
}
const command = commands[mode]
if (!command) process.exit(0)
const result = spawnSync(command, { stdio: "inherit", shell: true, env: process.env })
process.exit(result.status ?? 1)
