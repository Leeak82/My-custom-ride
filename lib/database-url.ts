const REQUIRED =
  "Set DATABASE_URL to the Supabase Session pooler URI (IPv4, port 5432), such as postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres."
const OPTIONAL = "Optional: set DIRECT_URL to the direct Postgres URI used for migrations. If DIRECT_URL is omitted, migrations use DATABASE_URL."

export function isPostgresUrl(url: string) {
  return url.startsWith("postgres://") || url.startsWith("postgresql://")
}

/** Why this process must not keep booting. Null means DATABASE_URL is a Postgres URI. */
export function postgresUrlProblem(url = process.env.DATABASE_URL || "") {
  if (isPostgresUrl(url)) return null
  if (url.startsWith("file:")) {
    return `Refusing to start: DATABASE_URL is a SQLite file: URL. This app uses Postgres. A file: database is wiped on every Render redeploy. ${REQUIRED} ${OPTIONAL}`
  }
  return `Refusing to start: DATABASE_URL is not set. ${REQUIRED} ${OPTIONAL}`
}

/** Keep Prisma from opening one connection per CPU on the Supabase session pooler. */
export function withConnectionLimit(url: string, limit = 5) {
  if (!isPostgresUrl(url)) return url
  try {
    const parsed = new URL(url)
    if (!parsed.searchParams.has("connection_limit")) parsed.searchParams.set("connection_limit", String(limit))
    if (!parsed.searchParams.has("pool_timeout")) parsed.searchParams.set("pool_timeout", "20")
    return parsed.toString()
  } catch {
    return url
  }
}

export function equalsFold(value: string) {
  return { equals: value, mode: "insensitive" as const }
}
