#!/usr/bin/env node
import { spawnSync } from "node:child_process"
import { writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { PREVIEW_DB_NAME, isolationFilePath, previewIsolationActive, retargetPreviewUrl } from "../lib/preview-database.mjs"

const real = join(dirname(fileURLToPath(import.meta.url)), "../node_modules/prisma/build/index.js")
const args = process.argv.slice(2)

function sanitize(text) {
  return String(text || "").replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted]").slice(0, 240)
}

function executeSql(sql, adminUrl) {
  return spawnSync(process.execPath, [real, "db", "execute", "--stdin", "--schema", "prisma/schema.prisma"], {
    input: sql,
    env: { ...process.env, DATABASE_URL: adminUrl, DIRECT_URL: adminUrl },
    encoding: "utf8",
  })
}

if (!previewIsolationActive() || !args.includes("push")) {
  const result = spawnSync(process.execPath, [real, ...args], { stdio: "inherit", env: process.env })
  process.exit(result.status ?? 1)
}

const adminUrl = process.env.DIRECT_URL || process.env.DATABASE_URL || ""
if (!adminUrl.startsWith("postgres")) {
  console.error("Refusing preview schema push: DATABASE_URL is not Postgres.")
  process.exit(1)
}

const createResult = executeSql(`CREATE DATABASE ${PREVIEW_DB_NAME};\n`, adminUrl)
const createText = `${createResult.stdout || ""}\n${createResult.stderr || ""}`
let mode = "schema"
if (createResult.status === 0 || /already exists/i.test(createText)) {
  const ping = executeSql("SELECT 1;\n", retargetPreviewUrl(adminUrl, "database"))
  if ((ping.status ?? 1) === 0) mode = "database"
}
if (mode === "schema") {
  const schemaResult = executeSql(`CREATE SCHEMA IF NOT EXISTS ${PREVIEW_DB_NAME};\n`, adminUrl)
  if ((schemaResult.status ?? 1) !== 0) {
    console.error(JSON.stringify({
      event: "preview_db_isolation_failed",
      create: sanitize(createText),
      schema: sanitize(`${schemaResult.stdout || ""}\n${schemaResult.stderr || ""}`),
    }))
    process.exit(schemaResult.status ?? 1)
  }
}

const extra = {}
for (const key of ["DATABASE_URL", "DIRECT_URL"]) {
  if (!process.env[key]) continue
  extra[key] = retargetPreviewUrl(process.env[key], mode)
}
writeFileSync(isolationFilePath(), JSON.stringify({ mode }))
console.log(JSON.stringify({ event: "preview_db_isolation", mode }))
const pushed = spawnSync(process.execPath, [real, ...args], { stdio: "inherit", env: { ...process.env, ...extra } })
process.exit(pushed.status ?? 1)
