import sharp from "sharp"
import type { EditMask } from "@/lib/mask"

export type Drift = {
  inside: number
  outside: number
}

/** Mean absolute grayscale difference, 0–255, inside and outside the mask. */
export async function measureDrift(original: Buffer, edited: Buffer, mask: EditMask): Promise<Drift> {
  const size = 48
  const [a, b, m] = await Promise.all([
    downGray(original, size),
    downGray(edited, size),
    downMask(mask, size),
  ])
  let inside = 0
  let insideN = 0
  let outside = 0
  let outsideN = 0
  for (let i = 0; i < a.length; i++) {
    const delta = Math.abs(a[i] - b[i])
    if (m[i] >= 128) {
      inside += delta
      insideN += 1
    } else {
      outside += delta
      outsideN += 1
    }
  }
  return {
    inside: insideN ? inside / insideN : 0,
    outside: outsideN ? outside / outsideN : 0,
  }
}

/** JPEG noise outside the mask sits around 3. Above this, the edit leaked. */
export const LEAK_OUTSIDE = 8

export function assessQa(drift: Drift) {
  if (drift.inside < 4) {
    return { ok: false as const, reason: "too_little_change" as const }
  }
  if (drift.outside > LEAK_OUTSIDE) {
    return { ok: false as const, reason: "identity_leak" as const }
  }
  return { ok: true as const, reason: null }
}

async function downGray(image: Buffer, size: number) {
  return sharp(image).resize(size, size, { fit: "fill" }).grayscale().raw().toBuffer()
}

async function downMask(mask: EditMask, size: number) {
  const { data, info } = await sharp(Buffer.from(mask.edit), {
    raw: { width: mask.width, height: mask.height, channels: 1 },
  })
    .resize(size, size, { fit: "fill", kernel: "nearest" })
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true })
  if (info.channels === 1) return data
  const plane = Buffer.alloc(info.width * info.height)
  for (let i = 0; i < plane.length; i++) plane[i] = data[i * info.channels]
  return plane
}
