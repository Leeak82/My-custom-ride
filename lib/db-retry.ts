const CONNECTION_CODES = new Set(["P1001", "P1002", "P1017"])

export function isDatabaseConnectionError(error: unknown) {
  const code = typeof error === "object" && error && "code" in error ? String((error as { code?: unknown }).code) : ""
  if (CONNECTION_CODES.has(code)) return true
  const message = error instanceof Error ? error.message : String(error)
  return /can't reach database server|timed out fetching a new connection|server has closed the connection|connection pool|ECONNREFUSED|ETIMEDOUT/i.test(message)
}

export async function withDatabaseRetry<T>(run: () => Promise<T>, attempts = 3): Promise<T> {
  let last: unknown
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await run()
    } catch (error) {
      last = error
      if (!isDatabaseConnectionError(error) || attempt === attempts) throw error
      await new Promise((resolve) => setTimeout(resolve, 250 * attempt))
    }
  }
  throw last
}
