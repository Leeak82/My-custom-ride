import sharp from "sharp"
import { previewLogoCardLayout } from "@/lib/logo-preview"

export { NORMALIZED_LOGO_QUADS, logoQuadFromTransform, normalizeLogoPlacement, normalizeLogoTransform, scaleQuad } from "@/lib/logo-placement"
import { logoQuadFromTransform, NORMALIZED_LOGO_QUADS, normalizeLogoPlacement, normalizeLogoTransform, startingLogoTransform, type LogoTransform, type Quad } from "@/lib/logo-placement"

export function quadsFor(placement: string) {
  return [NORMALIZED_LOGO_QUADS[normalizeLogoPlacement(placement)]]
}

/** Legacy test/API helper; placement now starts from fixed normalized geometry, never tire detection. */
export async function doorPanelQuad(image: Buffer, width: number, height: number): Promise<Quad> {
  void image; void width; void height
  return NORMALIZED_LOGO_QUADS.driver_door
}

export async function rasterizeLogo(bytes: Buffer, mime: string) {
  if (bytes.byteLength > 5 * 1024 * 1024) throw new Error("Keep the logo under 5 MB.")
  const declaredSvg = mime === "image/svg+xml" || /<svg[\s>]/i.test(bytes.toString("utf8"))
  if (declaredSvg && unsafeSvg(bytes)) throw new Error("SVG logos cannot contain external resources or entities.")
  const probe = sharp(bytes)
  const meta = await probe.metadata().catch(() => null)
  const format = meta?.format
  if (!format || !["png", "jpeg", "webp", "svg"].includes(format)) {
    throw new Error("Upload a valid PNG, JPEG, WebP, or SVG logo.")
  }
  const isSvg = format === "svg"
  if (isSvg && unsafeSvg(bytes)) throw new Error("SVG logos cannot contain external resources or entities.")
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
    const png = await source.resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true }).png().toBuffer()
    return await keyUniformOpaqueBackground(png)
  } catch {
    throw new Error(isSvg ? "This SVG could not be rasterized. Export a PNG instead." : "Upload a valid raster logo.")
  }
}

async function keyUniformOpaqueBackground(png: Buffer) {
  const decoded = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const { width, height } = decoded.info
  const border: number[][] = []
  const pixel = (x: number, y: number) => { const i = (y * width + x) * 4; return [decoded.data[i], decoded.data[i + 1], decoded.data[i + 2], decoded.data[i + 3]] }
  for (let x = 0; x < width; x++) { border.push(pixel(x, 0)); if (height > 1) border.push(pixel(x, height - 1)) }
  for (let y = 1; y < height - 1; y++) { border.push(pixel(0, y)); if (width > 1) border.push(pixel(width - 1, y)) }
  if (border.some((value) => value[3] < 250)) return png
  const mean = [0, 1, 2].map((channel) => border.reduce((sum, value) => sum + value[channel], 0) / border.length)
  const spread = Math.max(...border.flatMap((value) => [0, 1, 2].map((channel) => Math.abs(value[channel] - mean[channel]))))
  if ((!mean.every((channel) => channel >= 238) && !mean.every((channel) => channel <= 17)) || spread > 14) return png
  const distance = (i: number) => Math.sqrt((decoded.data[i] - mean[0]) ** 2 + (decoded.data[i + 1] - mean[1]) ** 2 + (decoded.data[i + 2] - mean[2]) ** 2)
  const seen = new Uint8Array(width * height); const queue: number[] = []
  const seed = (x: number, y: number) => { const n = y * width + x; if (!seen[n] && distance(n * 4) < 50) { seen[n] = 1; queue.push(n) } }
  for (let x = 0; x < width; x++) { seed(x, 0); seed(x, height - 1) }
  for (let y = 1; y < height - 1; y++) { seed(0, y); seed(width - 1, y) }
  for (let q = 0; q < queue.length; q++) {
    const n = queue[q], x = n % width, y = Math.floor(n / width), i = n * 4, d = distance(i)
    decoded.data[i + 3] = Math.round(255 * Math.min(1, Math.max(0, (d - 10) / 40)))
    if (x) seed(x - 1, y); if (x + 1 < width) seed(x + 1, y); if (y) seed(x, y - 1); if (y + 1 < height) seed(x, y + 1)
  }
  // JPEG logos often leave background-colored holes enclosed by letters (for example the O in BOLT).
  // They cannot be reached by the border flood fill, so key only small enclosed background components.
  // Measured counters: the BOLT O hole is 3.44% of the image; the preserved enclosed white detail is 4.99%.
  const maxHole = Math.max(1, Math.floor(width * height * 0.04))
  const visited = new Uint8Array(seen)
  for (let start = 0; start < width * height; start++) {
    if (visited[start] || distance(start * 4) >= 42) continue
    const component: number[] = []; const pending = [start]; visited[start] = 1
    for (let q = 0; q < pending.length; q++) {
      const n = pending[q], x = n % width, y = Math.floor(n / width); component.push(n)
      const neighbors = [x ? n - 1 : -1, x + 1 < width ? n + 1 : -1, y ? n - width : -1, y + 1 < height ? n + width : -1]
      for (const next of neighbors) if (next >= 0 && !visited[next] && !seen[next] && distance(next * 4) < 42) { visited[next] = 1; pending.push(next) }
    }
    const componentSize = component.length
    if (componentSize > maxHole) continue
    for (const n of component) {
      const i = n * 4, d = distance(i)
      // A wider feather removes the light/dark JPEG fringe without eating the letter edge.
      decoded.data[i + 3] = Math.min(decoded.data[i + 3], Math.round(255 * Math.min(1, Math.max(0, (d - 8) / 34))))
    }
  }
  return sharp(decoded.data, { raw: { width, height, channels: 4 } }).png().toBuffer()
}

export async function stampLogo(
  image: Buffer,
  input: { logo: Buffer; placement: string; lines: string[]; scale?: number; transform?: LogoTransform },
) {
  const base = sharp(image)
  const meta = await base.metadata()
  const width = meta.width!
  const height = meta.height!
  const card = await logoCard(input.logo, input.lines)
  const cardMeta = await sharp(card).metadata()
  const transform = input.transform
    ? normalizeLogoTransform(input.transform, input.placement)
    : startingLogoTransform(input.placement, input.scale)
  const quad = logoQuadFromTransform(transform, cardMeta.width!, cardMeta.height!, width, height)
  const layers = []
  layers.push({ input: await warpOnto(card, width, height, quad), top: 0, left: 0 })
  return sharp(image).composite(layers).jpeg({ quality: 92 }).toBuffer()
}

export async function logoCard(logo: Buffer, lines: string[]) {
  const mark = await sharp(logo).resize({ width: 720, height: 720, fit: "inside", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer()
  const markMeta = await sharp(mark).metadata()
  const cleanLines = lines.filter(Boolean)
  const textPng = cleanLines.length ? await sharp(Buffer.from(textSvg(cleanLines, 720))).png().toBuffer() : null
  const textMeta = textPng ? await sharp(textPng).metadata() : null
  const { width, height } = logoCardLayout(markMeta.width ?? 1, markMeta.height ?? 1, cleanLines.length)
  const layers: Array<{ input: Buffer; top: number; left: number }> = [{ input: mark, top: 8, left: Math.round((width - (markMeta.width ?? 1)) / 2) }]
  if (textPng && textMeta?.height) layers.push({ input: textPng, top: (markMeta.height ?? 1) + 16, left: Math.round((width - (textMeta.width ?? 1)) / 2) })
  return sharp({
    create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite(layers)
    .png()
    .toBuffer()
}

export function logoCardLayout(markWidth: number, markHeight: number, lineCount: number) {
  return previewLogoCardLayout(markWidth, markHeight, lineCount)
}

function textSvg(lines: string[], width: number) {
  const size = 42
  const height = Math.max(64, lines.length * (size + 10) + 16)
  const rows = lines
    .map((line, index) => {
      const y = 36 + index * (size + 8)
      return `<text x="${width / 2}" y="${y}" text-anchor="middle" fill="#f4efe6" stroke="#111" stroke-width="2" paint-order="stroke" font-family="Arial, Helvetica, sans-serif" font-size="${size}" font-weight="700">${escapeXml(line)}</text>`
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
  return /<!ENTITY|<!DOCTYPE[^>]*\[|@import|(?:href|xlink:href)\s*=\s*["']\s*(?:https?:|file:|\/\/)/i.test(text)
}

function escapeXml(value: string) {
  return value.replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char] ?? char)
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}
