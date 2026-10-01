import { execFileSync, execSync } from "child_process"
import fs from "fs"
import { isPostgresUrl } from "../scripts/database-url.mjs"

export default function setup() {
  const url = process.env.DATABASE_URL || ""
  if (!isPostgresUrl(url)) {
    throw new Error("Tests need a postgresql:// DATABASE_URL. Run npm test so it can reach the local Postgres from docker compose.")
  }
  fs.mkdirSync("/tmp/car-modz-test-data", { recursive: true })
  execFileSync("psql", [url, "-v", "ON_ERROR_STOP=1", "-c", "DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;"], {
    stdio: "inherit",
  })
  execSync("npx prisma db push --skip-generate", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: url, DIRECT_URL: process.env.DIRECT_URL || url },
  })
}
