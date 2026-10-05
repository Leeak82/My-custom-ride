import sharp from "sharp"
import type { Product, RenderOptions } from "@/lib/catalog"
import { locateTires } from "@/lib/locate"
import { caliperRegions, tintMask } from "@/lib/segment"
import { stanceRequest } from "@/lib/prompt"

const BIKE_BANDS: Record<string, { hex: string; y: number; h: number }> = {
  exhaust: { hex: "#2c2c2c", y: 0.55, h: 0.32 },
  graphics: { hex: "#d35400", y: 0.24, h: 0.4 },
  mlights: { hex: "#fff1c9", y: 0.3, h: 0.18 },
  mseats: { hex: "#141414", y: 0.4, h: 0.22 },
  bars: { hex: "#111111", y: 0.14, h: 0.18 },
  levers: { hex: "#d0d4d8", y: 0.22, h: 0.12 },
  screen: { hex: "#9ec9e0", y: 0.1, h: 0.26 },
  fairing: { hex: "#161616", y: 0.4, h: 0.28 },
  tank: { hex: "#1b1b1b", y: 0.34, h: 0.16 },
}

export async function demoEdit(
  image: Buffer,
  product: Product,
  options: RenderOptions,
  width: number,
  height: number,
) {
  if (product.category === "paint") return colorize(image, options.hex || product.hex || "#6B6E70", 0.4)
  if (product.category === "calipers") return demoCalipers(image, product, options, width, height)
  if (product.category === "underglow") return demoUnderglow(image, product, options, width, height)
  if (product.category === "upholstery") return demoUpholstery(image, product, options, width, height)
  if (product.category === "audio") return demoAudio(image, width, height)
  if (product.category === "decal") return drawDecal(image, product, options, width, height)
  if (product.category === "fleet") return colorizeBand(image, "#d9d4c8", 0.3, 0.4, 0.12)
  if (product.category === "wrap") return colorize(image, product.hex || "#222", 0.62)
  if (product.category === "tint") return demoTint(image, product, options, width, height)
  if (product.category === "wheels" || product.category === "mwheels") {
    return drawWheels(image, width, height, options.finish || "Silver", product.visual)
  }
  const band = BIKE_BANDS[product.region] || BIKE_BANDS[product.category]
  if (band) return colorizeBand(image, band.hex, band.y, band.h, 0.55)
  if (product.category === "stance") return shiftRide(image, width, height, stanceRequest(product, options).signed)
  if (product.category === "bodykit") return colorize(image, "#1c1c1c", 0.35)
  if (product.category === "lights") return colorize(image, "#f4f1ea", 0.22)
  if (product.region === "steering") return drawWheel(image, width, height)
  if (product.region === "ambient") return colorize(image, product.hex || "#7fd4ff", 0.28)
  return colorize(image, product.hex || "#1a1a1a", 0.45)
}

function brightnessForVlt(vlt: number) {
  return 0.12 + (vlt / 100) * 0.78
}

async function colorize(image: Buffer, hex: string, amount: number) {
  const [tr, tg, tb] = hexToRgb(hex)
  const { data, info } = await sharp(image).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  for (let i = 0; i < data.length; i += 4) {
    data[i] = Math.round(data[i] * (1 - amount) + tr * amount)
    data[i + 1] = Math.round(data[i + 1] * (1 - amount) + tg * amount)
    data[i + 2] = Math.round(data[i + 2] * (1 - amount) + tb * amount)
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .jpeg({ quality: 88 })
    .toBuffer()
}

async function colorizeBand(image: Buffer, hex: string, y0: number, heightRatio: number, amount: number) {
  const [tr, tg, tb] = hexToRgb(hex)
  const { data, info } = await sharp(image).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const top = Math.round(info.height * y0)
  const bottom = Math.round(info.height * (y0 + heightRatio))
  for (let y = top; y < bottom; y++) {
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * 4
      data[i] = Math.round(data[i] * (1 - amount) + tr * amount)
      data[i + 1] = Math.round(data[i + 1] * (1 - amount) + tg * amount)
      data[i + 2] = Math.round(data[i + 2] * (1 - amount) + tb * amount)
    }
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .jpeg({ quality: 88 })
    .toBuffer()
}

async function demoTint(image: Buffer, product: Product, options: RenderOptions, width: number, height: number) {
  const mask = await tintMask(image, width, height, Boolean(options.visor))
  const factor = brightnessForVlt(product.vlt ?? 35)
  const { data, info } = await sharp(image).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const index = y * info.width + x
      if (mask.edit[Math.min(mask.edit.length - 1, index)] < 128) continue
      const pixel = index * 4
      data[pixel] = Math.round(data[pixel] * factor)
      data[pixel + 1] = Math.round(data[pixel + 1] * factor)
      data[pixel + 2] = Math.round(data[pixel + 2] * factor)
    }
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).jpeg({ quality: 88 }).toBuffer()
}

async function darken(image: Buffer, factor: number) {
  const { data, info } = await sharp(image).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  for (let i = 0; i < data.length; i += 4) {
    data[i] = Math.round(data[i] * factor)
    data[i + 1] = Math.round(data[i + 1] * factor)
    data[i + 2] = Math.round(data[i + 2] * factor)
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .jpeg({ quality: 88 })
    .toBuffer()
}

/**
 * Demo ride-height edit. sharp runs extract before extend inside one pipeline, so crop first and pad after.
 * The output is always width x height. A wheel-gap stripe is drawn inside the vehicle band so the change
 * survives the masked demo composite: lighter (more air) for a lift, darker for a drop.
 */
export async function shiftRide(image: Buffer, width: number, height: number, inches: number) {
  const limit = Math.max(1, Math.floor(height / 4))
  const dy = Math.max(-limit, Math.min(limit, Math.round(height * -inches * 0.012)))
  const background = { r: 28, g: 28, b: 26 }
  const base = sharp(image).resize(width, height, { fit: "fill" })
  const shifted = dy === 0
    ? await base.toBuffer()
    : dy > 0
      ? await sharp(await base.toBuffer()).extract({ left: 0, top: 0, width, height: height - dy }).extend({ top: dy, bottom: 0, left: 0, right: 0, background }).toBuffer()
      : await sharp(await base.toBuffer()).extract({ left: 0, top: -dy, width, height: height + dy }).extend({ top: 0, bottom: -dy, left: 0, right: 0, background }).toBuffer()
  const gap = Math.max(2, Math.abs(dy))
  const top = Math.min(height - gap, Math.round(height * 0.72))
  const left = Math.round(width * 0.15)
  const tone = inches > 0 ? "#bfbfbf" : "#050505"
  const stripe = Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><rect x="${left}" y="${top}" width="${Math.round(width * 0.7)}" height="${gap}" fill="${tone}"/></svg>`)
  return sharp(shifted).composite([{ input: stripe, left: 0, top: 0 }]).jpeg({ quality: 88 }).toBuffer()
}

async function drawWheels(
  image: Buffer,
  width: number,
  height: number,
  finish: string,
  visual: string,
) {
  const color = finishColor(finish)
  const spokes = visual.includes("mesh") ? 18 : visual.includes("five") || visual.includes("5") ? 5 : 6
  const tires = await locateTires(image, width, height)
  const wheels = tires.map((tire) => wheelSvg(tire.x, tire.y, tire.r, color, spokes)).join("")
  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">${wheels}</svg>`
  return sharp(image)
    .composite([{ input: Buffer.from(svg), top: 0, left: 0 }])
    .jpeg({ quality: 88 })
    .toBuffer()
}

function wheelSvg(cx: number, cy: number, r: number, color: string, spokes: number) {
  const lines: string[] = []
  for (let i = 0; i < spokes; i++) {
    const a = (Math.PI * 2 * i) / spokes
    const x2 = cx + Math.cos(a) * r * 0.78
    const y2 = cy + Math.sin(a) * r * 0.78
    lines.push(
      `<line x1="${cx}" y1="${cy}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${color}" stroke-width="${Math.max(2, r * 0.06)}" />`,
    )
  }
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#111" />
    <circle cx="${cx}" cy="${cy}" r="${Math.round(r * 0.86)}" fill="none" stroke="${color}" stroke-width="${Math.max(3, r * 0.1)}" />
    ${lines.join("")}
    <circle cx="${cx}" cy="${cy}" r="${Math.round(r * 0.18)}" fill="${color}" />`
}

async function drawWheel(image: Buffer, width: number, height: number) {
  const cx = Math.round(width * 0.5)
  const cy = Math.round(height * 0.62)
  const r = Math.round(Math.min(width, height) * 0.22)
  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="#1a1a1a" stroke="#d7d2c8" stroke-width="${Math.max(6, r * 0.08)}" />
    <circle cx="${cx}" cy="${cy}" r="${Math.round(r * 0.22)}" fill="#c8c2b6" />
  </svg>`
  return sharp(image)
    .composite([{ input: Buffer.from(svg), top: 0, left: 0 }])
    .jpeg({ quality: 88 })
    .toBuffer()
}

function finishColor(finish: string) {
  const map: Record<string, string> = {
    Bronze: "#8C5A32",
    "Race Bronze": "#8C5A32",
    "Satin Bronze": "#8C5A32",
    "Matte Bronze": "#7A5340",
    Gold: "#C6A15B",
    Silver: "#D5D7DC",
    "Gloss Silver": "#D5D7DC",
    "Brilliant Silver": "#E4E6EA",
    "Titanium Silver": "#C5C8CE",
    "Silver Polished": "#EEEFF2",
    "GT Silver": "#C9CCD1",
    "Championship White": "#F3F1EA",
    "Rally White": "#F4F1E8",
    "Ceramic Pearl White": "#F7F4EE",
    "Racing White": "#F5F5F2",
    "Diamond Dark": "#2C2E31",
    "Pressed Graphite": "#3A3D40",
    "Matte Black": "#1A1A1A",
    "Gloss Black": "#111111",
    "Flat Black": "#161616",
    Black: "#141414",
    "Satin Black": "#1C1C1C",
    "Semi Gloss Black": "#1A1A1A",
    "Racing Hyper Black": "#101114",
    "Asphalt Black": "#2A2B2E",
    Anthracite: "#3E4248",
    "Carbon Grey": "#5C6168",
    "Matte Grey": "#6A6E74",
    "Super Dark Gunmetal": "#2E3238",
    "Satin Titanium": "#8E939A",
    SBC: "#8A8E93",
    Asteroid: "#6B6258",
  }
  return map[finish] || "#C8CCD2"
}

async function drawDecal(image: Buffer, product: Product, options: RenderOptions, width: number, height: number) {
  const hex = options.hex || product.hex || "#C8102E"
  const text = escapeXml(options.text || "")
  const font = Math.max(18, Math.round(height * 0.06))
  let shapes = ""
  if (product.region === "stripes") {
    shapes = `<rect x="${(width * 0.44).toFixed(1)}" y="${(height * 0.08).toFixed(1)}" width="${(width * 0.045).toFixed(1)}" height="${(height * 0.7).toFixed(1)}" fill="${hex}" />
      <rect x="${(width * 0.52).toFixed(1)}" y="${(height * 0.08).toFixed(1)}" width="${(width * 0.045).toFixed(1)}" height="${(height * 0.7).toFixed(1)}" fill="${hex}" />`
  } else if (product.region === "hood") {
    shapes = `<path d="M ${width * 0.32} ${height * 0.16} L ${width * 0.68} ${height * 0.16} L ${width * 0.6} ${height * 0.34} L ${width * 0.4} ${height * 0.34} Z" fill="${hex}" opacity="0.9" />`
  } else if (product.region === "quarter") {
    shapes = `<rect x="${(width * 0.62).toFixed(1)}" y="${(height * 0.36).toFixed(1)}" width="${(width * 0.08).toFixed(1)}" height="${(height * 0.08).toFixed(1)}" fill="${hex}" />
      <rect x="${(width * 0.72).toFixed(1)}" y="${(height * 0.4).toFixed(1)}" width="${(width * 0.06).toFixed(1)}" height="${(height * 0.05).toFixed(1)}" fill="${hex}" />`
  } else {
    shapes = `<text x="${(width * 0.22).toFixed(1)}" y="${(height * 0.5).toFixed(1)}" fill="${hex}" font-family="Arial, Helvetica, sans-serif" font-size="${font}" font-weight="700">${text || "CAR"}</text>`
  }
  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">${shapes}</svg>`
  return sharp(image).composite([{ input: Buffer.from(svg), top: 0, left: 0 }]).jpeg({ quality: 88 }).toBuffer()
}

async function demoUpholstery(image: Buffer, product: Product, options: RenderOptions, width: number, height: number) {
  const material = product.hex || "#1a1a1a"
  const stitch = options.hex || "#C8102E"
  if (product.region === "stitch") return drawStitch(image, width, height, stitch)
  if (product.region === "diamond") return drawDiamond(image, width, height, stitch)
  if (product.region === "inserts") return drawPerforation(image, width, height)
  if (product.region === "headliner") {
    const roof = await colorizeBand(image, material, 0.02, 0.22, 0.45)
    if (product.id !== "uph-starlight-sedan") return roof
    const dots: string[] = []
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 8; col++) {
        const cx = width * (0.18 + col * 0.08)
        const cy = height * (0.05 + row * 0.035)
        dots.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="1.6" fill="#f4f7ff" />`)
      }
    }
    return overlaySvg(roof, width, height, dots.join(""))
  }
  if (product.region === "floor" || product.region === "carpet") return colorizeBand(image, material, 0.72, 0.24, 0.5)
  if (product.stitch) {
    const covered = await colorize(image, material, 0.42)
    return drawStitch(covered, width, height, stitch)
  }
  return colorize(image, material, product.region === "dash" ? 0.28 : 0.4)
}

async function demoAudio(image: Buffer, width: number, height: number) {
  const box = `<rect x="${(width * 0.3).toFixed(1)}" y="${(height * 0.62).toFixed(1)}" width="${(width * 0.4).toFixed(1)}" height="${(height * 0.22).toFixed(1)}" rx="8" fill="#1a1a1a" />
    <circle cx="${(width * 0.5).toFixed(1)}" cy="${(height * 0.73).toFixed(1)}" r="${(Math.min(width, height) * 0.06).toFixed(1)}" fill="none" stroke="#c8c8c8" stroke-width="3" />`
  return overlaySvg(image, width, height, box)
}

async function drawStitch(image: Buffer, width: number, height: number, hex: string) {
  const y = height * 0.58
  const rows = [0, 1, 2]
    .map((row) => {
      const yy = y + row * height * 0.06
      return `<line x1="${width * 0.22}" y1="${yy.toFixed(1)}" x2="${width * 0.78}" y2="${yy.toFixed(1)}" stroke="${hex}" stroke-width="${Math.max(2, height * 0.008)}" stroke-dasharray="${Math.max(6, width * 0.02)} ${Math.max(4, width * 0.012)}" />`
    })
    .join("")
  return overlaySvg(image, width, height, rows)
}

async function drawDiamond(image: Buffer, width: number, height: number, hex: string) {
  const left = width * 0.28
  const top = height * 0.48
  const size = Math.min(width, height) * 0.08
  const lines: string[] = []
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4; col++) {
      const cx = left + col * size * 1.15
      const cy = top + row * size * 0.7
      lines.push(
        `<path d="M ${cx} ${cy} L ${cx + size / 2} ${cy + size / 2} L ${cx} ${cy + size} L ${cx - size / 2} ${cy + size / 2} Z" fill="none" stroke="${hex}" stroke-width="2" />`,
      )
    }
  }
  return overlaySvg(image, width, height, lines.join(""))
}

async function drawPerforation(image: Buffer, width: number, height: number) {
  const dots: string[] = []
  const r = Math.max(1.5, width * 0.004)
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 10; col++) {
      const cx = width * 0.3 + col * width * 0.04
      const cy = height * 0.5 + row * height * 0.035
      dots.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="#111" opacity="0.85" />`)
    }
  }
  return overlaySvg(image, width, height, dots.join(""))
}

function overlaySvg(image: Buffer, width: number, height: number, shapes: string) {
  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">${shapes}</svg>`
  return sharp(image).composite([{ input: Buffer.from(svg), top: 0, left: 0 }]).jpeg({ quality: 88 }).toBuffer()
}

async function demoCalipers(image: Buffer, product: Product, options: RenderOptions, width: number, height: number) {
  const hex = options.hex || product.hex || "#E10600"
  const regions = await caliperRegions(image, width, height)
  const word = escapeXml(options.text || "")
  const shapes = regions
    .map((region) => {
      const cx = region.type === "ellipse" ? region.cx * width : 0
      const cy = region.type === "ellipse" ? region.cy * height : 0
      const rx = region.type === "ellipse" ? region.rx * width : 0
      const ry = region.type === "ellipse" ? region.ry * height : 0
      const label = word
        ? `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" text-anchor="middle" fill="#111" font-family="Arial, Helvetica, sans-serif" font-size="${Math.max(8, ry * 0.45).toFixed(1)}" font-weight="700">${word}</text>`
        : ""
      return `<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="${hex}" />${label}`
    })
    .join("")
  return overlaySvg(image, width, height, shapes)
}

async function demoUnderglow(image: Buffer, product: Product, options: RenderOptions, width: number, height: number) {
  const spots = await locateTires(image, width, height)
  const base = options.night ? await darken(image, 0.82) : image
  const hex = options.hex || product.hex || "#7C3AED"
  const amount = options.intensity === "high" ? 0.72 : options.intensity === "low" ? 0.28 : 0.48
  const contact = Math.max(...spots.map((spot) => spot.y + spot.r * 0.92))
  const cy = Math.min(height * 0.97, contact - height * 0.01)
  const left = Math.min(...spots.map((spot) => spot.x + spot.r))
  const right = Math.max(...spots.map((spot) => spot.x - spot.r))
  const cx = (left + right) / 2
  const rx = Math.max(width * 0.08, Math.abs(right - left) * 0.42)
  const ry = Math.max(6, height * 0.035)
  const glow = `<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="${hex}" opacity="${amount}" />`
  return overlaySvg(base, width, height, glow)
}

function escapeXml(value: string) {
  return value.replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char] ?? char)
}

function hexToRgb(hex: string) {
  const clean = hex.replace("#", "")
  const value = Number.parseInt(clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean, 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}
