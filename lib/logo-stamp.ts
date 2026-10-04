import sharp from "sharp"
import { locateTires } from "@/lib/locate"

export { NORMALIZED_LOGO_QUADS, normalizeLogoPlacement, scaleQuad } from "@/lib/logo-placement"
import { NORMALIZED_LOGO_QUADS, normalizeLogoPlacement, scaleQuad, type Quad } from "@/lib/logo-placement"

export function quadsFor(placement: string) {
  return [NORMALIZED_LOGO_QUADS[normalizeLogoPlacement(placement)]]
}

export async function rasterizeLogo(bytes: Buffer, mime: string) {
  if (bytes.byteLength > 5 * 1024 * 1024) throw new Error("Keep the logo under 5 MB.")
  void mime
  const svgText = bytes.subarray(0, 512).toString("utf8").toLowerCase()
  if (svgText.includes("<svg") && unsafeSvg(bytes)) throw new Error("SVG logos cannot contain external resources or entities.")
  const probe = sharp(bytes)
  const meta = await probe.metadata().catch(() => null)
  const format = meta?.format
  if (!format || !["png", "jpeg", "webp", "svg"].includes(format)) {
    throw new Error("Upload a valid PNG, JPEG, WebP, or SVG logo.")
  }
  const isSvg = format === "svg"
  if (!meta.width || !meta.height) throw new Error("Logo dimensions could not be read.")
  if (meta.width > 4000 || meta.height > 4000) throw new Error("Logo dimensions must be 4000 px or smaller.")
  let source = probe.rotate()
  if (isSvg) {
    const density = Math.max(1, Math.min(300, Math.floor((72 * 2400) / Math.max(meta.width, meta.height))))
    source = sharp(bytes, { density })
  }
  try {
    // Always encode a fresh PNG. Uploaded bytes (especially active SVG content and metadata)
    // must never be persisted or passed into the render pipeline.
    return await source.resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true }).png().toBuffer()
  } catch {
    throw new Error(isSvg ? "This SVG could not be rasterized. Export a PNG instead." : "Upload a valid raster logo.")
  }
}

export async function stampLogo(
  image: Buffer,
  input: { logo: Buffer; placement: string; lines: string[]; scale?: number },
) {
  const base = sharp(image)
  const meta = await base.metadata()
  const width = meta.width!
  const height = meta.height!
  const card = await logoCard(input.logo, input.lines)
  const quad = scaleQuad(await placementQuadForImage(image, width, height, input.placement), input.scale)
  const layers = []
  layers.push({ input: await warpOnto(card, width, height, quad), top: 0, left: 0 })
  return sharp(image).composite(layers).jpeg({ quality: 92 }).toBuffer()
}

export async function placementQuadForImage(image: Buffer, width: number, height: number, value: string): Promise<Quad> {
  const placement = normalizeLogoPlacement(value)
  if (placement === "driver_door") return doorPanelQuad(image, width, height)
  if (placement === "passenger_door") {
    const near = await doorPanelQuad(image, width, height)
    return near.map(([x, y]) => [clamp01(1 - x), y]) as Quad
  }
  const tires = [...(await locateTires(image, width, height))].sort((a, b) => a.x - b.x)
  const left = clamp01((tires[0].x - tires[0].r * 1.5) / width)
  const right = clamp01((tires.at(-1)!.x + tires.at(-1)!.r * 1.5) / width)
  const top = clamp01((Math.min(...tires.map((spot) => spot.y - spot.r)) / height) - 0.32)
  const bottom = clamp01(Math.min(...tires.map((spot) => spot.y + spot.r * 0.15)) / height)
  const span = right - left
  if (placement === "hood") return [[left + span * 0.28, top], [right - span * 0.28, top], [right - span * 0.18, top + (bottom - top) * 0.42], [left + span * 0.18, top + (bottom - top) * 0.42]]
  return [[right - span * 0.32, top + (bottom - top) * 0.34], [right - span * 0.03, top + (bottom - top) * 0.37], [right - span * 0.05, top + (bottom - top) * 0.76], [right - span * 0.34, top + (bottom - top) * 0.73]]
}

/** Door skin between the wheel arches, below the window line, warped as a trapezoid. */
export async function doorPanelQuad(image: Buffer, width: number, height: number): Promise<Quad> {
  const spots = [...(await locateTires(image, width, height))].sort((a, b) => a.x - b.x)
  const front = spots[0]
  const rear = spots[spots.length - 1]
  const left = (front.x + front.r * 1.12) / width
  const right = (rear.x - rear.r * 1.12) / width
  if (!(right - left > 0.06)) {
    return [
      [0.4, 0.4],
      [0.6, 0.39],
      [0.64, 0.62],
      [0.36, 0.63],
    ]
  }
  const belt = (Math.min(front.y, rear.y) - Math.max(front.r, rear.r) * 0.7) / height
  const rocker = (Math.min(front.y, rear.y) - Math.max(front.r, rear.r) * 0.04) / height
  const span = right - left
  const inset = span * 0.08
  const top = clamp01(belt)
  const bottom = clamp01(Math.max(belt + 0.12, rocker))
  return [
    [clamp01(left + inset), top],
    [clamp01(right - inset), clamp01(top + 0.012)],
    [clamp01(right), bottom],
    [clamp01(left), clamp01(bottom + 0.012)],
  ]
}

function clamp01(value: number) {
  return Math.min(0.98, Math.max(0.02, value))
}

async function logoCard(logo: Buffer, lines: string[]) {
  const mark = await sharp(logo).resize({ width: 720, height: 720, fit: "inside", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer()
  const markMeta = await sharp(mark).metadata()
  const cleanLines = lines.filter(Boolean)
  const textPng = cleanLines.length ? await sharp(Buffer.from(textSvg(cleanLines, 720))).png().toBuffer() : null
  const textMeta = textPng ? await sharp(textPng).metadata() : null
  const width = Math.max(markMeta.width ?? 1, textMeta?.width ?? 0) + 40
  const height = (markMeta.height ?? 1) + (textMeta?.height ? textMeta.height + 16 : 0) + 16
  const layers: Array<{ input: Buffer; top: number; left: number }> = [{ input: mark, top: 8, left: Math.round((width - (markMeta.width ?? 1)) / 2) }]
  if (textPng && textMeta?.height) layers.push({ input: textPng, top: (markMeta.height ?? 1) + 16, left: Math.round((width - (textMeta.width ?? 1)) / 2) })
  return sharp({
    create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite(layers)
    .png()
    .toBuffer()
}

function textSvg(lines: string[], width: number) {
  const size = 42
  const height = Math.max(64, lines.length * (size + 10) + 16)
  const rows = lines
    .map((line, index) => {
      const y = 36 + index * (size + 8)
      return `<text x="0" y="${y}" fill="#f4efe6" font-family="Arial, Helvetica, sans-serif" font-size="${size}" font-weight="700">${escapeXml(line)}</text>`
    })
    .join("")
  return `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">${rows}</svg>`
}

export async function warpOnto(card: Buffer, width: number, height: number, quad: Quad) {
  const src = await sharp(card).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const sw = src.info.width
  const sh = src.info.height
  const dest = Buffer.alloc(width * height * 4)
  const pixels = [
    [0, 0],
    [sw - 1, 0],
    [sw - 1, sh - 1],
    [0, sh - 1],
  ]
  const target = quad.map(([x, y]) => [x * (width - 1), y * (height - 1)])
  const H = homography(target, pixels)
  let minX = width
  let minY = height
  let maxX = 0
  let maxY = 0
  for (const [x, y] of target) {
    minX = Math.min(minX, Math.floor(x))
    minY = Math.min(minY, Math.floor(y))
    maxX = Math.max(maxX, Math.ceil(x))
    maxY = Math.max(maxY, Math.ceil(y))
  }
  minX = clamp(minX, 0, width - 1)
  minY = clamp(minY, 0, height - 1)
  maxX = clamp(maxX, 0, width - 1)
  maxY = clamp(maxY, 0, height - 1)
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (!pointInQuad(x, y, target)) continue
      const [u, v] = apply(H, x, y)
      const sample = bilinear(src.data, sw, sh, u, v)
      if (sample[3] < 8) continue
      const o = (y * width + x) * 4
      const a = sample[3] / 255
      dest[o] = sample[0]
      dest[o + 1] = sample[1]
      dest[o + 2] = sample[2]
      // Let the vehicle's paint highlights and shadows remain visible through the mark.
      dest[o + 3] = Math.round(sample[3] * 0.82)
      void a
    }
  }
  return sharp(dest, { raw: { width, height, channels: 4 } }).png().toBuffer()
}

function bilinear(data: Buffer, width: number, height: number, u: number, v: number) {
  if (u < 0 || v < 0 || u >= width - 1 || v >= height - 1) return [0, 0, 0, 0]
  const x0 = Math.floor(u)
  const y0 = Math.floor(v)
  const dx = u - x0
  const dy = v - y0
  const out = [0, 0, 0, 0]
  for (let c = 0; c < 4; c++) {
    const i00 = (y0 * width + x0) * 4 + c
    const i10 = i00 + 4
    const i01 = i00 + width * 4
    const i11 = i01 + 4
    out[c] =
      data[i00] * (1 - dx) * (1 - dy) +
      data[i10] * dx * (1 - dy) +
      data[i01] * (1 - dx) * dy +
      data[i11] * dx * dy
  }
  return out
}

function pointInQuad(x: number, y: number, quad: number[][]) {
  let inside = false
  for (let i = 0, j = quad.length - 1; i < quad.length; j = i++) {
    const [xi, yi] = quad[i]
    const [xj, yj] = quad[j]
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi
    if (intersect) inside = !inside
  }
  return inside
}

export function homography(src: number[][], dst: number[][]) {
  const A: number[][] = []
  const b: number[] = []
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i]
    const [u, v] = dst[i]
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y])
    b.push(u)
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y])
    b.push(v)
  }
  const h = solve(A, b)
  return [...h, 1]
}

function apply(H: number[], x: number, y: number) {
  const w = H[6] * x + H[7] * y + H[8]
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]
}

function solve(A: number[][], b: number[]) {
  const n = b.length
  const M = A.map((row, i) => [...row, b[i]])
  for (let col = 0; col < n; col++) {
    let pivot = col
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(M[row][col]) > Math.abs(M[pivot][col])) pivot = row
    }
    ;[M[col], M[pivot]] = [M[pivot], M[col]]
    const div = M[col][col] || 1e-12
    for (let k = col; k <= n; k++) M[col][k] /= div
    for (let row = 0; row < n; row++) {
      if (row === col) continue
      const factor = M[row][col]
      for (let k = col; k <= n; k++) M[row][k] -= factor * M[col][k]
    }
  }
  return M.map((row) => row[n])
}

function unsafeSvg(bytes: Buffer) {
  const text = bytes.toString("utf8")
  return /<!DOCTYPE|<!ENTITY|@import|(?:href|xlink:href)\s*=\s*["']\s*(?:https?:|file:|\/\/)/i.test(text)
}

function escapeXml(value: string) {
  return value.replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char] ?? char)
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}
