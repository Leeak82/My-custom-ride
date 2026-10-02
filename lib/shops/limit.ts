const nextAt = new Map<string, number>()

/** Wait for a shared gap so public geocoders are not stampeded. "busy" means the queue is already too long. */
export function pace(bucket: string, gapMs: number, maxWaitMs = 8_000): Promise<"go" | "busy"> {
  const now = Date.now()
  const at = Math.max(now, nextAt.get(bucket) ?? 0)
  const wait = at - now
  if (wait > maxWaitMs) return Promise.resolve("busy")
  nextAt.set(bucket, at + gapMs)
  if (wait <= 0) return Promise.resolve("go")
  return new Promise((resolve) => setTimeout(() => resolve("go"), wait))
}
