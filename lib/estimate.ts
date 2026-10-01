/** Pull the published dollar range out of a catalog price note. Missing notes stay out of the total. */
export function priceRange(note: string | null | undefined): { low: number; high: number } | null {
  if (!note) return null
  const range = note.match(/\$([\d,]+)\s*[–-]\s*\$?([\d,]+)/)
  if (range) {
    const low = Number(range[1].replace(/,/g, ""))
    const high = Number(range[2].replace(/,/g, ""))
    if (Number.isFinite(low) && Number.isFinite(high) && high >= low) return { low, high }
  }
  const single = note.match(/\$([\d,]+(?:\.\d+)?)/)
  if (!single) return null
  const value = Number(single[1].replace(/,/g, ""))
  if (!Number.isFinite(value)) return null
  return { low: value, high: value }
}

export function estimateLabel(notes: Array<string | null | undefined>) {
  let low = 0
  let high = 0
  let counted = 0
  for (const note of notes) {
    const range = priceRange(note)
    if (!range) continue
    low += range.low
    high += range.high
    counted += 1
  }
  if (!counted) return "No catalog price on these parts"
  const format = (value: number) =>
    value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: value % 1 ? 2 : 0 })
  if (low === high) return `About ${format(low)}`
  return `About ${format(low)}–${format(high)}`
}
