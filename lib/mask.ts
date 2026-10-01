import sharp from "sharp"

export type Region =
  | { type: "band"; x: number; y: number; w: number; h: number }
  | { type: "ellipse"; cx: number; cy: number; rx: number; ry: number }

/**
 * Geometric fallback used when part detection finds nothing separable
 * (a flat swatch, a failed vision call). 255 means "this pixel may change".
 * The pipeline prefers lib/segment.ts, which follows wheels, glass, and panels.
 */
export const REGIONS: Record<string, Region> = {
  wheels: { type: "band", x: 0.04, y: 0.5, w: 0.92, h: 0.46 },
  wrap: { type: "band", x: 0.05, y: 0.06, w: 0.9, h: 0.86 },
  glass: { type: "band", x: 0.12, y: 0.16, w: 0.76, h: 0.38 },
  stance: { type: "band", x: 0.05, y: 0.28, w: 0.9, h: 0.66 },
  seats: { type: "band", x: 0.06, y: 0.42, w: 0.88, h: 0.54 },
  steering: { type: "ellipse", cx: 0.5, cy: 0.62, rx: 0.24, ry: 0.3 },
  ambient: { type: "band", x: 0.04, y: 0.4, w: 0.92, h: 0.56 },
  bodykit: { type: "band", x: 0.08, y: 0.42, w: 0.84, h: 0.5 },
  lights: { type: "band", x: 0.08, y: 0.28, w: 0.84, h: 0.28 },
  shifter: { type: "ellipse", cx: 0.62, cy: 0.72, rx: 0.12, ry: 0.14 },
  trim: { type: "band", x: 0.08, y: 0.55, w: 0.84, h: 0.28 },
  exhaust: { type: "band", x: 0.42, y: 0.55, w: 0.5, h: 0.32 },
  mwheels: { type: "band", x: 0.04, y: 0.48, w: 0.92, h: 0.46 },
  graphics: { type: "band", x: 0.12, y: 0.22, w: 0.76, h: 0.42 },
  mlights: { type: "band", x: 0.08, y: 0.28, w: 0.4, h: 0.22 },
  mseats: { type: "band", x: 0.28, y: 0.38, w: 0.44, h: 0.24 },
  bars: { type: "band", x: 0.18, y: 0.12, w: 0.64, h: 0.2 },
  levers: { type: "ellipse", cx: 0.22, cy: 0.28, rx: 0.1, ry: 0.08 },
  screen: { type: "band", x: 0.28, y: 0.08, w: 0.44, h: 0.28 },
  fairing: { type: "band", x: 0.55, y: 0.32, w: 0.38, h: 0.36 },
  tank: { type: "ellipse", cx: 0.48, cy: 0.4, rx: 0.16, ry: 0.12 },
  paint: { type: "band", x: 0.05, y: 0.06, w: 0.9, h: 0.86 },
  stripes: { type: "band", x: 0.38, y: 0.08, w: 0.24, h: 0.7 },
  hood: { type: "band", x: 0.28, y: 0.12, w: 0.44, h: 0.28 },
  doors: { type: "band", x: 0.18, y: 0.32, w: 0.38, h: 0.34 },
  quarter: { type: "band", x: 0.55, y: 0.32, w: 0.28, h: 0.28 },
  rear: { type: "band", x: 0.58, y: 0.28, w: 0.32, h: 0.32 },
  fleet: { type: "band", x: 0.05, y: 0.06, w: 0.9, h: 0.86 },
  stitch: { type: "band", x: 0.18, y: 0.42, w: 0.64, h: 0.4 },
  diamond: { type: "band", x: 0.22, y: 0.44, w: 0.56, h: 0.34 },
  inserts: { type: "band", x: 0.24, y: 0.46, w: 0.52, h: 0.28 },
  headliner: { type: "band", x: 0.08, y: 0.02, w: 0.84, h: 0.22 },
  floor: { type: "band", x: 0.08, y: 0.72, w: 0.84, h: 0.24 },
  carpet: { type: "band", x: 0.08, y: 0.72, w: 0.84, h: 0.24 },
  cargo: { type: "band", x: 0.18, y: 0.55, w: 0.64, h: 0.38 },
  trunk: { type: "band", x: 0.18, y: 0.55, w: 0.64, h: 0.38 },
  doorcards: { type: "band", x: 0.02, y: 0.28, w: 0.28, h: 0.55 },
  dash: { type: "band", x: 0.16, y: 0.18, w: 0.68, h: 0.22 },
  calipers: { type: "ellipse", cx: 0.3, cy: 0.74, rx: 0.028, ry: 0.04 },
  underglow: { type: "band", x: 0.04, y: 0.72, w: 0.92, h: 0.26 },
}

export type EditMask = {
  width: number
  height: number
  /** 0–255, 255 = allow the edit */
  edit: Uint8Array
}

export function buildEditMask(
  width: number,
  height: number,
  regionKey: string,
  regionOverride?: Region,
): EditMask {
  const region = regionOverride ?? REGIONS[regionKey] ?? REGIONS.wrap
  return rasterRegions(width, height, [region])
}

export function rasterRegions(width: number, height: number, regions: Region[]): EditMask {
  const edit = new Uint8Array(width * height)
  const feather = Math.max(10, Math.round(Math.min(width, height) * 0.02))
  const featherX = feather / width
  const featherY = feather / height

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const nx = (x + 0.5) / width
      const ny = (y + 0.5) / height
      let coverage = 0
      for (const region of regions) {
        const value =
          region.type === "band"
            ? bandCoverage(nx, ny, region, featherX, featherY)
            : ellipseCoverage(nx, ny, region, featherX, featherY)
        if (value > coverage) coverage = value
      }
      edit[y * width + x] = Math.round(Math.max(0, Math.min(1, coverage)) * 255)
    }
  }

  return { width, height, edit }
}

function bandCoverage(
  nx: number,
  ny: number,
  region: Extract<Region, { type: "band" }>,
  featherX: number,
  featherY: number,
) {
  const left = smooth(nx, region.x, featherX)
  const right = smooth(region.x + region.w, nx, featherX)
  const top = smooth(ny, region.y, featherY)
  const bottom = smooth(region.y + region.h, ny, featherY)
  return left * right * top * bottom
}

function ellipseCoverage(
  nx: number,
  ny: number,
  region: Extract<Region, { type: "ellipse" }>,
  featherX: number,
  featherY: number,
) {
  const rx = Math.max(region.rx, 0.01)
  const ry = Math.max(region.ry, 0.01)
  const d = Math.hypot((nx - region.cx) / rx, (ny - region.cy) / ry)
  const feather = Math.max(featherX / rx, featherY / ry, 0.04)
  if (d <= 1) return 1
  if (d >= 1 + feather) return 0
  return 1 - (d - 1) / feather
}

function smooth(value: number, edge: number, feather: number) {
  if (feather <= 0) return value >= edge ? 1 : 0
  if (value <= edge) return 0
  if (value >= edge + feather) return 1
  return (value - edge) / feather
}

/** OpenAI edits: alpha 0 marks the area to change. */
export async function openaiMaskPng(mask: EditMask) {
  const rgba = Buffer.alloc(mask.width * mask.height * 4)
  for (let i = 0; i < mask.edit.length; i++) {
    const alpha = 255 - mask.edit[i]
    rgba[i * 4 + 3] = alpha
  }
  return sharp(rgba, {
    raw: { width: mask.width, height: mask.height, channels: 4 },
  })
    .png()
    .toBuffer()
}
