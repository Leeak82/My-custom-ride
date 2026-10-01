import { execFileSync, spawnSync } from "node:child_process"

const REQUIRED =
  "Set DATABASE_URL to the Supabase Session pooler URI (IPv4, port 5432), such as postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres."
const OPTIONAL = "Optional: set DIRECT_URL to the direct Postgres URI used for migrations. If DIRECT_URL is omitted, migrations use DATABASE_URL."

export const LOCAL_DATABASE_URLS = [
  "postgresql://carmodz:carmodz@127.0.0.1:54329/carmodz",
  "postgresql://carmodz:carmodz@127.0.0.1:5432/carmodz",
]

export function isPostgresUrl(url) {
  return url.startsWith("postgres://") || url.startsWith("postgresql://")
}

export function postgresUrlProblem(url = process.env.DATABASE_URL || "") {
  if (isPostgresUrl(url)) return null
  if (url.startsWith("file:")) {
    return `Refusing to start: DATABASE_URL is a SQLite file: URL. This app uses Postgres. A file: database is wiped on every Render redeploy. ${REQUIRED} ${OPTIONAL}`
  }
  return `Refusing to start: DATABASE_URL is not set. ${REQUIRED} ${OPTIONAL}`
}

function canQuery(url) {
  try {
    execFileSync("psql", [url, "-c", "select 1"], { stdio: "ignore" })
    return true
  } catch {
    return false
  }
}

async function pickTestUrl() {
  for (const url of LOCAL_DATABASE_URLS) {
    if (canQuery(url)) return url
  }
  const compose = spawnSync("docker", ["compose", "up", "-d"], { stdio: "inherit" })
  if (compose.status !== 0) return ""
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (canQuery(LOCAL_DATABASE_URLS[0])) return LOCAL_DATABASE_URLS[0]
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
  return ""
}

export async function applyDatabaseEnv({ testMode }) {
  if (testMode && !isPostgresUrl(process.env.DATABASE_URL || "")) {
    const url = await pickTestUrl()
    if (!url) {
      return {
        problem:
          "Refusing to start tests: no Postgres is running. Start it with docker compose up -d, then use postgresql://carmodz:carmodz@127.0.0.1:54329/carmodz. A local Postgres on port 5432 with the same user, password, and database name also works.",
      }
    }
    process.env.DATABASE_URL = url
  }
  const problem = postgresUrlProblem(process.env.DATABASE_URL || "")
  if (problem) return { problem }
  if (!process.env.DIRECT_URL) process.env.DIRECT_URL = process.env.DATABASE_URL
  return { problem: null }
}
