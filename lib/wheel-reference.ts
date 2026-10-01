import sharp from "sharp"
import type { Product, RenderOptions } from "@/lib/catalog"

const FINISH: Record<string, string> = {
  Bronze: "#8C5A32",
  "Race Bronze": "#8C5A32",
  "Satin Bronze": "#8C5A32",
  "Matte Bronze": "#7A5340",
  Gold: "#C6A15B",
  Silver: "#D5D7DC",
  "Gloss Silver": "#D5D7DC",
  "Championship White": "#F3F1EA",
  "Rally White": "#F4F1E8",
  "Diamond Dark": "#3A3D42",
  "Matte Black": "#1A1A1A",
  "Gloss Black": "#111111",
  Black: "#161616",
  "Racing White": "#F5F5F2",
  "Satin Black": "#1C1C1C",
  Anthracite: "#3E4248",
  "Pressed Graphite": "#4A4E55",
  SBC: "#C6A15B",
  "Satin Titanium": "#8E9298",
  "Brilliant Silver": "#E4E6EA",
  "GT Silver": "#C5C8CE",
  Asteroid: "#6A6258",
  "Super Dark Gunmetal": "#2A2C30",
  "Ceramic Pearl White": "#F7F4EE",
}

const WORDS: Record<string, number> = {
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  twelve: 12,
}

export function spokeLayout(visual: string) {
  const text = visual.toLowerCase()
  if (text.includes("mesh")) return { spokes: 18, style: "mesh" as const }
  if (text.includes("y-shaped") || text.includes("y shaped")) return { spokes: 5, style: "y" as const }
  const named = text.match(/\b(three|four|five|six|seven|eight|nine|ten|twelve)\b/)
  const numeric = text.match(/\b(\d{1,2})\b/)
  const count = named ? WORDS[named[1]] : numeric ? Number(numeric[1]) : 6
  const spokes = Math.min(12, Math.max(3, count))
  if (text.includes("split") || text.includes("twin") || text.includes("double")) {
    return { spokes, style: "split" as const }
  }
  return { spokes, style: "straight" as const }
}

export function finishColor(name?: string) {
  if (!name) return "#C8CCD2"
  return FINISH[name] || "#C8CCD2"
}

/** A labeled face of the catalog wheel. Not a photo of a trademarked product. */
export async function wheelReferenceJpeg(product: Product, options: RenderOptions) {
  const layout = spokeLayout(product.visual)
  const face = finishColor(options.finish || product.finishes?.[0])
  const lip = layout.style === "mesh" ? "#d9d4cc" : face
  const spokes = spokeMarkup(layout.spokes, layout.style, face)
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
  <rect width="640" height="640" fill="#141414"/>
  <circle cx="320" cy="320" r="268" fill="#101010"/>
  <circle cx="320" cy="320" r="248" fill="none" stroke="#2a2a2a" stroke-width="36"/>
  <circle cx="320" cy="320" r="228" fill="none" stroke="${lip}" stroke-width="18"/>
  ${spokes}
  <circle cx="320" cy="320" r="54" fill="#1b1b1b" stroke="${face}" stroke-width="8"/>
  <circle cx="320" cy="320" r="16" fill="#0e0e0e"/>
</svg>`
  return sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer()
}

function spokeMarkup(count: number, style: "mesh" | "y" | "split" | "straight", face: string) {
  const lines: string[] = []
  if (style === "mesh") {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI
      lines.push(bar(angle, 70, 210, 3, face))
      lines.push(bar(angle + Math.PI / 2, 70, 210, 3, face))
    }
    return lines.join("\n")
  }
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 - Math.PI / 2
    if (style === "split") {
      lines.push(bar(angle - 0.08, 58, 214, 10, face))
      lines.push(bar(angle + 0.08, 58, 214, 10, face))
    } else if (style === "y") {
      lines.push(bar(angle, 58, 140, 16, face))
      lines.push(bar(angle - 0.22, 130, 214, 12, face))
      lines.push(bar(angle + 0.22, 130, 214, 12, face))
    } else {
      const thick = count <= 6 ? 18 : 8
      lines.push(bar(angle, 58, 216, thick, face))
    }
  }
  return lines.join("\n")
}

function bar(angle: number, inner: number, outer: number, width: number, fill: string) {
  const a = point(angle, inner)
  const b = point(angle, outer)
  return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${fill}" stroke-width="${width}" stroke-linecap="round"/>`
}

function point(angle: number, radius: number) {
  return { x: 320 + Math.cos(angle) * radius, y: 320 + Math.sin(angle) * radius }
}
