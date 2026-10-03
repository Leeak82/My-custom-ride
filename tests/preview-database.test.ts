import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { applyPreviewDatabaseEnv, PREVIEW_DB_NAME, retargetPreviewUrl } from "@/lib/preview-database.mjs"

const ORIGINAL_FLAG = process.env.IS_PULL_REQUEST
const ORIGINAL_URL = process.env.DATABASE_URL
const ORIGINAL_DIRECT = process.env.DIRECT_URL
const ORIGINAL_PHASE = process.env.NEXT_PHASE

afterEach(() => {
  if (ORIGINAL_FLAG === undefined) delete process.env.IS_PULL_REQUEST
  else process.env.IS_PULL_REQUEST = ORIGINAL_FLAG
  if (ORIGINAL_URL === undefined) delete process.env.DATABASE_URL
  else process.env.DATABASE_URL = ORIGINAL_URL
  if (ORIGINAL_DIRECT === undefined) delete process.env.DIRECT_URL
  else process.env.DIRECT_URL = ORIGINAL_DIRECT
  if (ORIGINAL_PHASE === undefined) delete process.env.NEXT_PHASE
  else process.env.NEXT_PHASE = ORIGINAL_PHASE
})

describe("preview database isolation", () => {
  it("moves a copied production URL onto its own database", () => {
    const next = retargetPreviewUrl("postgresql://user:secret@db.example:5432/postgres?sslmode=require", "database")
    const parsed = new URL(next)
    expect(parsed.pathname).toBe(`/${PREVIEW_DB_NAME}`)
    expect(parsed.searchParams.get("sslmode")).toBe("require")
    expect(parsed.searchParams.get("schema")).toBeNull()
    expect(parsed.password).toBe("secret")
  })

  it("keeps the server and selects a separate schema when a new database is refused", () => {
    const next = retargetPreviewUrl("postgresql://user:secret@aws-0-us-east-1.pooler.supabase.com:5432/postgres", "schema")
    const parsed = new URL(next)
    expect(parsed.pathname).toBe("/postgres")
    expect(parsed.searchParams.get("schema")).toBe(PREVIEW_DB_NAME)
    expect(parsed.hostname).toContain("supabase.com")
  })

  it("does not touch a database while Next is still building the preview", () => {
    process.env.IS_PULL_REQUEST = "true"
    process.env.NEXT_PHASE = "phase-production-build"
    process.env.DATABASE_URL = "postgresql://user:secret@db.example:5432/postgres"
    process.env.DIRECT_URL = "postgresql://user:secret@db.example:5432/postgres"
    expect(applyPreviewDatabaseEnv()).toEqual({ active: false, mode: null })
    expect(process.env.DATABASE_URL).toContain("preview_build_blocked")
    expect(process.env.DIRECT_URL).toContain("preview_build_blocked")
    delete process.env.NEXT_PHASE
  })

  it("refuses to boot a preview that has not isolated its database", () => {
    process.env.IS_PULL_REQUEST = "true"
    process.env.DATABASE_URL = "postgresql://user:secret@db.example:5432/postgres"
    process.env.MCR_PREVIEW_ISOLATION_FILE = join(tmpdir(), "mcr-preview-missing.json")
    expect(() => applyPreviewDatabaseEnv()).toThrow(/no isolated database/)
    expect(process.env.DATABASE_URL).toContain("/postgres")
    delete process.env.MCR_PREVIEW_ISOLATION_FILE
  })

  it("rewrites the runtime URL from the isolation file", () => {
    const dir = mkdtempSync(join(tmpdir(), "mcr-preview-"))
    const file = join(dir, "isolation.json")
    writeFileSync(file, JSON.stringify({ mode: "schema" }))
    process.env.IS_PULL_REQUEST = "true"
    process.env.DATABASE_URL = "postgresql://user:secret@db.example:5432/postgres?sslmode=require"
    process.env.DIRECT_URL = "postgresql://user:secret@db.example:5432/postgres"
    const previous = process.env.MCR_PREVIEW_ISOLATION_FILE
    process.env.MCR_PREVIEW_ISOLATION_FILE = file
    try {
      expect(applyPreviewDatabaseEnv()).toEqual({ active: true, mode: "schema" })
      expect(new URL(process.env.DATABASE_URL || "").searchParams.get("schema")).toBe(PREVIEW_DB_NAME)
      expect(new URL(process.env.DIRECT_URL || "").searchParams.get("schema")).toBe(PREVIEW_DB_NAME)
      expect(new URL(process.env.DATABASE_URL || "").searchParams.get("sslmode")).toBe("require")
    } finally {
      if (previous === undefined) delete process.env.MCR_PREVIEW_ISOLATION_FILE
      else process.env.MCR_PREVIEW_ISOLATION_FILE = previous
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
