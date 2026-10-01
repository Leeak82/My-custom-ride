/**
 * Fetch the Wheel Fitment API v2 schema and check the field names the client reads.
 * /v2/schema/ is 403 without an API key, so this stays out of the test suite.
 *
 * Usage: npm run wheel-size:schema
 */
import { missingWheelSizeFields } from "../lib/fitment/schema"
import { WHEEL_SIZE_API, WHEEL_SIZE_PATHS } from "../lib/fitment/wheel-size"

async function main() {
  const key = process.env.WHEEL_SIZE_API_KEY?.trim()
  if (!key) {
    console.log("WHEEL_SIZE_API_KEY is unset. Schema check skipped.")
    return
  }
  const url = new URL(WHEEL_SIZE_PATHS.schema, WHEEL_SIZE_API)
  url.searchParams.set("user_key", key)
  const response = await fetch(url, { headers: { accept: "application/json" } })
  if (!response.ok) {
    console.error(`Schema request failed: HTTP ${response.status}`)
    process.exitCode = 1
    return
  }
  const spec = await response.json()
  const missing = missingWheelSizeFields(spec)
  if (missing.length) {
    console.error("Schema is missing fields the client reads:")
    for (const item of missing) console.error(`- ${item}`)
    process.exitCode = 1
    return
  }
  console.log("Wheel-Size v2 schema matches the client field names.")
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Schema check failed."
  console.error(message)
  process.exitCode = 1
})
