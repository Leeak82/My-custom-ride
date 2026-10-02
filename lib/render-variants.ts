/**
 * One variant at a time. Two image edits at once exhaust the 512 MB instance.
 * A failed variant does not discard one that already finished.
 */
export async function settleVariants<T>(count: number, persist: () => Promise<T>): Promise<{ rows: T[]; errors: unknown[] }> {
  const n = Math.max(0, Math.floor(count))
  const rows: T[] = []
  const errors: unknown[] = []
  for (let index = 0; index < n; index += 1) {
    try {
      rows.push(await persist())
    } catch (error) {
      errors.push(error)
    }
  }
  if (!rows.length && errors.length) {
    const first = errors[0]
    throw first instanceof Error ? first : new Error(String(first))
  }
  return { rows, errors }
}
