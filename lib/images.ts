import sharp, { type OverlayOptions } from "sharp"
import type { EditMask } from "@/lib/mask"

sharp.concurrency(1)
sharp.cache(false)

export async function normalizePhoto(bytes: Buffer, maxEdge = 1600) {
  const pipeline = sharp(bytes, { failOn: "none" }).rotate()
  const meta = await pipeline.metadata()
  if (!meta.width || !meta.height) {
    throw new Error("Could not read that image. Export a JPEG, PNG, or WebP.")
  }
  if (meta.width < 320 || meta.height < 320) {
    throw new Error("Use a photo at least 320 pixels on the short side. A larger phone photo stays sharper.")
  }
  if (Math.max(meta.width, meta.height) / Math.min(meta.width, meta.height) > 3) {
    throw new Error("Crop your photo a bit")
  }
  if (meta.width * meta.height > 40_000_000) {
    throw new Error("That image is too large to process.")
  }
  const jpeg = await pipeline
    .resize({
      width: maxEdge,
      height: maxEdge,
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

export const BAD_RENDER_OUTPUT = "This version didn't come out right, try again."

export class RenderOutputError extends Error {
  constructor(message = BAD_RENDER_OUTPUT) {
    super(message)
    this.name = "RenderOutputError"
  }
}

/**
 * Fully decode a generated image before it can be persisted.
 * Reject dimension mismatches and the known truncated-response signature:
 * an almost-uniform black lower quarter.
 */
export async function assertRenderOutput(bytes: Buffer, expectedWidth: number, expectedHeight: number) {
  let decoded: { data: Buffer; info: { width: number; height: number; channels: number } }
  try {
    decoded = await sharp(bytes, { failOn: "error" })
      .toColourspace("srgb")
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true }) as typeof decoded
  } catch {
    throw new RenderOutputError()
  }

  const { width, height, channels } = decoded.info
  if (width !== expectedWidth || height !== expectedHeight || channels < 3) {
    throw new RenderOutputError()
  }

  const startY = Math.floor(height * 0.75)
  let count = 0
  let dark = 0
  let sum = 0
  let sumSquares = 0
  for (let y = startY; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * channels
      const brightness =
        decoded.data[offset] * 0.2126 +
        decoded.data[offset + 1] * 0.7152 +
        decoded.data[offset + 2] * 0.0722
      count += 1
      if (brightness < 16) dark += 1
      sum += brightness
      sumSquares += brightness * brightness
    }
  }
  const mean = count ? sum / count : 0
  const variance = count ? Math.max(0, sumSquares / count - mean * mean) : 0
  if (count && dark / count >= 0.98 && mean < 8 && variance < 16) {
    throw new RenderOutputError()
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
    const longEdge = Math.max(width, height)
    const margin = Math.max(8, Math.round(longEdge * 0.02))
    const desiredFont = Math.max(12, Math.round(longEdge * 0.022))
    const maxMarkWidth = Math.max(1, Math.round(width * 0.25))
    const fontSize = Math.max(8, Math.min(desiredFont, Math.floor(maxMarkWidth / 12.8)))
    const markWidth = Math.min(maxMarkWidth, Math.round(fontSize * 12.8))
    const markHeight = Math.round(fontSize * 1.7)
    layers.push({
      input: Buffer.from(wordmark(markWidth, markHeight, fontSize)),
      top: Math.max(0, height - markHeight - margin),
      left: Math.max(0, width - markWidth - margin),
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

/**
 * Keep the model output only where it actually differs from the original
 * (blurred absolute difference, closed to fill holes, then dilated and feathered).
 * Original pixels are restored everywhere else. An optional `limit` (0–255)
 * rejects changes outside that mask.
 */
export async function compositeChanged(
  original: Buffer,
  edited: Buffer,
  options: { threshold?: number; grow?: number; feather?: number; close?: number; limit?: Uint8Array } = {},
) {
  const meta = await sharp(original).metadata()
  const width = meta.width!
  const height = meta.height!
  const threshold = options.threshold ?? 22
  const grow = options.grow ?? Math.max(6, Math.round(Math.min(width, height) * 0.012))
  const feather = options.feather ?? Math.max(4, Math.round(Math.min(width, height) * 0.01))
  const [base, next] = await Promise.all([
    sharp(original).removeAlpha().raw().toBuffer(),
    sharp(edited).resize(width, height, { fit: "fill" }).removeAlpha().raw().toBuffer(),
  ])
  const [bb, nb] = await Promise.all([
    sharp(base, { raw: { width, height, channels: 3 } }).blur(2).raw().toBuffer(),
    sharp(next, { raw: { width, height, channels: 3 } }).blur(2).raw().toBuffer(),
  ])
  const diff = Buffer.alloc(width * height)
  for (let i = 0; i < diff.length; i++) {
    const o = i * 3
    const d = Math.max(Math.abs(bb[o] - nb[o]), Math.abs(bb[o + 1] - nb[o + 1]), Math.abs(bb[o + 2] - nb[o + 2]))
    let v = d > threshold ? 255 : 0
    if (options.limit && options.limit[i] < 128) v = 0
    diff[i] = v
  }
  const close = options.close ?? Math.max(8, Math.round(Math.min(width, height) * 0.035))
  const dil = await sharp(diff, { raw: { width, height, channels: 1 } }).blur(close).extractChannel(0).raw().toBuffer()
  for (let i = 0; i < dil.length; i++) dil[i] = dil[i] > 40 ? 255 : 0
  const ero = await sharp(dil, { raw: { width, height, channels: 1 } }).blur(close).extractChannel(0).raw().toBuffer()
  for (let i = 0; i < ero.length; i++) {
    let v = ero[i] > 215 || diff[i] ? 255 : 0
    if (options.limit && options.limit[i] < 128) v = 0
    ero[i] = v
  }
  const grown = await sharp(ero, { raw: { width, height, channels: 1 } }).blur(grow).extractChannel(0).raw().toBuffer()
  for (let i = 0; i < grown.length; i++) grown[i] = grown[i] > 12 ? 255 : 0
  const alpha = await sharp(grown, { raw: { width, height, channels: 1 } }).blur(feather).extractChannel(0).raw().toBuffer()
  const out = Buffer.alloc(width * height * 3)
  let changed = 0
  for (let i = 0; i < alpha.length; i++) {
    let t = alpha[i] / 255
    if (options.limit && options.limit[i] < 128) t = 0
    if (t > 0.5) changed++
    const o = i * 3
    out[o] = Math.round(base[o] * (1 - t) + next[o] * t)
    out[o + 1] = Math.round(base[o + 1] * (1 - t) + next[o + 1] * t)
    out[o + 2] = Math.round(base[o + 2] * (1 - t) + next[o + 2] * t)
  }
  const image = await sharp(out, { raw: { width, height, channels: 3 } }).jpeg({ quality: 90 }).toBuffer()
  return { image, changedFraction: changed / alpha.length }
}

function wordmark(width: number, height: number, font: number) {
  const radius = Math.round(height / 2)
  return `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <rect width="100%" height="100%" rx="${radius}" fill="#111" fill-opacity="0.55"/>
    <rect x="${Math.round(font * 0.45)}" y="${Math.round(font * 0.32)}" width="${Math.round(font * 2.15)}" height="${Math.round(font * 1.06)}" rx="${Math.round(font * 0.3)}" fill="#C6FF00"/>
    <text x="${Math.round(font * 1.525)}" y="52%" text-anchor="middle" dominant-baseline="middle" fill="#111" font-family="Arial, Helvetica, sans-serif" font-size="${Math.round(font * 0.64)}" font-weight="800">MCR</text>
    <text x="${Math.round(font * 2.95)}" y="52%" dominant-baseline="middle" fill="#fff" font-family="Arial, Helvetica, sans-serif" font-size="${font}" font-weight="700" letter-spacing="0.25" textLength="${Math.round(font * 9.4)}" lengthAdjust="spacingAndGlyphs">MY CUSTOM RIDE</text>
  </svg>`
}
