import { readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

export const PREVIEW_DB_NAME = "mcr_studio_preview"
export const PREVIEW_ISOLATION_FILE = join(tmpdir(), "mcr-preview-isolation.json")

export function previewIsolationActive() {
  return process.env.IS_PULL_REQUEST === "true"
}

/** Point a copied production URL at the preview database or schema. */
export function retargetPreviewUrl(url, mode) {
  const parsed = new URL(url)
  if (mode === "database") {
    parsed.pathname = `/${PREVIEW_DB_NAME}`
    parsed.searchParams.delete("schema")
    return parsed.toString()
  }
  parsed.searchParams.set("schema", PREVIEW_DB_NAME)
  return parsed.toString()
}

export function isolationFilePath() {
  return process.env.MCR_PREVIEW_ISOLATION_FILE || PREVIEW_ISOLATION_FILE
}

export function readPreviewIsolation() {
  const raw = readFileSync(/* turbopackIgnore: true */ isolationFilePath(), "utf8")
  const parsed = JSON.parse(raw)
  if (parsed?.mode !== "database" && parsed?.mode !== "schema") {
    throw new Error("Preview database isolation file is invalid.")
  }
  return parsed.mode
}

/**
 * Preview instances copy the production DATABASE_URL. Rewrite it before Prisma
 * opens a connection. Missing isolation refuses to boot rather than using production.
 */
export function applyPreviewDatabaseEnv() {
  if (!previewIsolationActive()) return { active: false, mode: null }
  // next build imports the Prisma client while collecting pages. Isolation is written later, when the container starts.
  if (process.env.NEXT_PHASE === "phase-production-build") {
    const blocked = "postgresql://preview:preview@127.0.0.1:1/preview_build_blocked"
    process.env.DATABASE_URL = blocked
    if (process.env.DIRECT_URL) process.env.DIRECT_URL = blocked
    return { active: false, mode: null }
  }
  let mode
  try {
    mode = readPreviewIsolation()
  } catch {
    throw new Error("Refusing to start: this preview has no isolated database.")
  }
  for (const key of ["DATABASE_URL", "DIRECT_URL"]) {
    const current = process.env[key]
    if (!current) continue
    process.env[key] = retargetPreviewUrl(current, mode)
  }
  const database = process.env.DATABASE_URL || ""
  const parsed = new URL(database)
  const isolated = parsed.pathname === `/${PREVIEW_DB_NAME}` || parsed.searchParams.get("schema") === PREVIEW_DB_NAME
  if (!isolated) throw new Error("Refusing to start: preview database isolation did not take effect.")
  return { active: true, mode }
}
