export type Quad = [[number, number], [number, number], [number, number], [number, number]]

export const LOGO_PLACEMENTS = ["driver_door", "passenger_door", "tailgate", "hood"] as const
export type LogoPlacement = (typeof LOGO_PLACEMENTS)[number]
export type LogoTransform = { x: number; y: number; scale: number; rotation: number }

/** Normalized panel geometry shared by the browser preview and server fallback. */
export const NORMALIZED_LOGO_QUADS: Record<LogoPlacement, Quad> = {
  driver_door: [[0.23, 0.39], [0.49, 0.37], [0.51, 0.61], [0.21, 0.64]],
  passenger_door: [[0.52, 0.37], [0.78, 0.39], [0.81, 0.64], [0.5, 0.61]],
  tailgate: [[0.61, 0.34], [0.88, 0.37], [0.86, 0.57], [0.59, 0.55]],
  hood: [[0.33, 0.2], [0.68, 0.2], [0.63, 0.4], [0.37, 0.41]],
}

export function normalizeLogoPlacement(value?: string): LogoPlacement {
  if (value === "driver_door" || value === "passenger_door" || value === "tailgate" || value === "hood") return value
  if (value === "rear") return "tailgate"
  // Legacy doors/fleet renders targeted the visible near-side door.
  if (value === "doors" || value === "fleet") return "driver_door"
  return "driver_door"
}

export function scaleQuad(quad: Quad, requestedScale = 1): Quad {
  const scale = Math.min(1.4, Math.max(0.6, Number.isFinite(requestedScale) ? requestedScale : 1))
  const cx = quad.reduce((sum, point) => sum + point[0], 0) / 4
  const cy = quad.reduce((sum, point) => sum + point[1], 0) / 4
  const scaled = quad.map(([x, y]) => [cx + (x - cx) * scale, cy + (y - cy) * scale]) as Quad
  const minX = Math.min(...scaled.map(([x]) => x)); const maxX = Math.max(...scaled.map(([x]) => x))
  const minY = Math.min(...scaled.map(([, y]) => y)); const maxY = Math.max(...scaled.map(([, y]) => y))
  const dx = minX < 0.02 ? 0.02 - minX : maxX > 0.98 ? 0.98 - maxX : 0
  const dy = minY < 0.02 ? 0.02 - minY : maxY > 0.98 ? 0.98 - maxY : 0
  return scaled.map(([x, y]) => [x + dx, y + dy]) as Quad
}

export function startingLogoTransform(value?: string, scale = 1): LogoTransform {
  const quad = NORMALIZED_LOGO_QUADS[normalizeLogoPlacement(value)]
  return {
    x: quad.reduce((sum, [x]) => sum + x, 0) / 4,
    y: quad.reduce((sum, [, y]) => sum + y, 0) / 4,
    scale: clamp(scale, 0.6, 1.4),
    rotation: 0,
  }
}

export function normalizeLogoTransform(value: Partial<LogoTransform> | undefined, fallback?: string): LogoTransform {
  const start = startingLogoTransform(fallback)
  return {
    x: clamp(finite(value?.x, start.x), 0, 1),
    y: clamp(finite(value?.y, start.y), 0, 1),
    scale: clamp(finite(value?.scale, start.scale), 0.6, 1.4),
    rotation: 0,
  }
}

/** Pixel-faithful geometry used by both the natural-size browser preview and Sharp. */
export function clampLogoTransformToBounds(transformInput: Partial<LogoTransform>, logoWidth: number, logoHeight: number, photoWidth: number, photoHeight: number): LogoTransform {
  const transform = normalizeLogoTransform(transformInput)
  const width = Math.min(0.92, 0.28 * transform.scale)
  const height = Math.min(0.92, width * (photoWidth / photoHeight) * (logoHeight / logoWidth))
  return { ...transform, x: clamp(transform.x, width / 2 + 0.01, 0.99 - width / 2), y: clamp(transform.y, height / 2 + 0.01, 0.99 - height / 2), rotation: 0 }
}

export function logoQuadFromTransform(transformInput: Partial<LogoTransform>, logoWidth: number, logoHeight: number, photoWidth: number, photoHeight: number): Quad {
  const transform = clampLogoTransformToBounds(transformInput, logoWidth, logoHeight, photoWidth, photoHeight)
  const width = Math.min(0.92, 0.28 * transform.scale)
  const height = Math.min(0.92, width * (photoWidth / photoHeight) * (logoHeight / logoWidth))
  return [[transform.x - width / 2, transform.y - height / 2], [transform.x + width / 2, transform.y - height / 2], [transform.x + width / 2, transform.y + height / 2], [transform.x - width / 2, transform.y + height / 2]]
}

function finite(value: number | undefined, fallback: number) { return typeof value === "number" && Number.isFinite(value) ? value : fallback }
function clamp(value: number, min: number, max: number) { return Math.min(max, Math.max(min, value)) }
