import sharp, { type OverlayOptions } from "sharp"
import type { EditMask } from "@/lib/mask"

const MAX_EDGE = 1600

export async function normalizePhoto(bytes: Buffer) {
  const pipeline = sharp(bytes, { failOn: "none" }).rotate()
  const meta = await pipeline.metadata()
  if (!meta.width || !meta.height) {
    throw new Error("Could not read that image. Export a JPEG, PNG, or WebP.")
  }
  if (meta.width < 320 || meta.height < 320) {
    throw new Error("Use a photo at least 320 pixels on the short side. A larger phone photo stays sharper.")
  }
  if (meta.width * meta.height > 40_000_000) {
    throw new Error("That image is too large to process.")
  }
  const jpeg = await pipeline
    .resize({
      width: MAX_EDGE,
      height: MAX_EDGE,
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality: 86 })
    .toBuffer()
  const sized = await sharp(jpeg).metadata()
  return {
    jpeg,
    width: sized.width ?? meta.width,
    height: sized.height ?? meta.height,
  }
}

export async function compositeMasked(original: Buffer, edited: Buffer, mask: EditMask) {
  const { width, height } = mask
  const [base, next] = await Promise.all([
    sharp(original).resize(width, height, { fit: "fill" }).ensureAlpha().raw().toBuffer(),
    sharp(edited).resize(width, height, { fit: "fill" }).ensureAlpha().raw().toBuffer(),
  ])
  const out = Buffer.alloc(base.length)
  for (let i = 0; i < mask.edit.length; i++) {
    const t = mask.edit[i] / 255
    const keep = 1 - t
    const o = i * 4
    out[o] = Math.round(base[o] * keep + next[o] * t)
    out[o + 1] = Math.round(base[o + 1] * keep + next[o + 1] * t)
    out[o + 2] = Math.round(base[o + 2] * keep + next[o + 2] * t)
    out[o + 3] = 255
  }
  return sharp(out, { raw: { width, height, channels: 4 } })
    .jpeg({ quality: 88 })
    .toBuffer()
}

export async function decorateDisplay(
  image: Buffer,
  options: { watermark: boolean; demo: boolean },
) {
  if (!options.watermark && !options.demo) return image
  const meta = await sharp(image).metadata()
  const width = meta.width ?? 1200
  const height = meta.height ?? 800
  const layers: OverlayOptions[] = []
  if (options.demo) {
    layers.push({
      input: Buffer.from(demoBadge(Math.round(width * 0.28))),
      top: Math.round(height * 0.03),
      left: Math.round(width * 0.03),
    })
  }
  if (options.watermark) {
    const markWidth = Math.round(width * 0.32)
    layers.push({
      input: Buffer.from(wordmark(markWidth)),
      gravity: "southeast",
    })
  }
  return sharp(image).composite(layers).jpeg({ quality: 88 }).toBuffer()
}

function demoBadge(width: number) {
  const height = Math.round(width * 0.22)
  return `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <rect width="100%" height="100%" rx="${Math.round(height / 2)}" fill="#14120f" fill-opacity="0.82"/>
    <text x="50%" y="54%" text-anchor="middle" dominant-baseline="middle" fill="#f4efe6" font-family="Georgia, serif" font-size="${Math.round(height * 0.38)}" letter-spacing="1">DEMO PREVIEW</text>
  </svg>`
}

function wordmark(width: number) {
  const height = Math.round(width * 0.18)
  return `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <text x="96%" y="70%" text-anchor="end" fill="#f7f3ea" fill-opacity="0.72" font-family="Georgia, serif" font-size="${Math.round(height * 0.62)}" letter-spacing="2">STILLFRAME</text>
  </svg>`
}
