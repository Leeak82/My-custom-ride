export async function mapPool<T, R>(items: T[], limit: number, run: (item: T, index: number) => Promise<R>): Promise<R[]> {
  if (!items.length) return []
  const results = new Array<R>(items.length)
  let cursor = 0
  const workers = Math.min(Math.max(1, limit), items.length)
  await Promise.all(Array.from({ length: workers }, async () => {
    while (cursor < items.length) {
      const index = cursor
      cursor += 1
      results[index] = await run(items[index], index)
    }
  }))
  return results
}

export async function settleAll<T>(tasks: Array<Promise<T>>, onReject?: (reason: unknown) => void): Promise<T[]> {
  const settled = await Promise.allSettled(tasks)
  let reported = false
  return settled.flatMap((item) => {
    if (item.status === "fulfilled") return [item.value]
    if (!reported) {
      reported = true
      onReject?.(item.reason)
    }
    return []
  })
}
