import sharp from "sharp"

/** Share of downscaled pixels that moved enough to see. JPEG noise stays under this. */
export const VISIBLE_CHANGE_MIN = 0.0015

export class NoVisibleChangeError extends Error {
  readonly code = "no_visible_change"
  constructor() {
    super("no_visible_change")
  }
}

export async function changedFraction(before: Buffer, after: Buffer) {
  const size = 96
  const [a, b] = await Promise.all([
    sharp(before).resize(size, size, { fit: "fill" }).removeAlpha().raw().toBuffer(),
    sharp(after).resize(size, size, { fit: "fill" }).removeAlpha().raw().toBuffer(),
  ])
  let changed = 0
  const pixels = size * size
  for (let i = 0; i < a.length; i += 3) {
    const delta = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])
    if (delta > 36) changed += 1
  }
  return changed / pixels
}
