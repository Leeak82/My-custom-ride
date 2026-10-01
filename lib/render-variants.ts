/** Run every variant at once. Keep the ones that finish when another fails. */
export async function settleVariants<T>(count: number, persist: () => Promise<T>): Promise<{ rows: T[]; errors: unknown[] }> {
  const n = Math.max(0, Math.floor(count))
  if (n === 0) return { rows: [], errors: [] }
  const settled = await Promise.allSettled(Array.from({ length: n }, () => persist()))
  const rows: T[] = []
  const errors: unknown[] = []
  for (const item of settled) {
    if (item.status === "fulfilled") rows.push(item.value)
    else errors.push(item.reason)
  }
  if (!rows.length && errors.length) {
    const first = errors[0]
    throw first instanceof Error ? first : new Error(String(first))
  }
  return { rows, errors }
}
