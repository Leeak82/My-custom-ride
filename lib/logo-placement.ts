export type Quad = [[number, number], [number, number], [number, number], [number, number]]

export const LOGO_PLACEMENTS = ["driver_door", "passenger_door", "tailgate", "hood"] as const
export type LogoPlacement = (typeof LOGO_PLACEMENTS)[number]

/** Normalized panel geometry shared by the browser preview and server fallback. */
export const NORMALIZED_LOGO_QUADS: Record<LogoPlacement, Quad> = {
  driver_door: [[0.22, 0.39], [0.49, 0.37], [0.5, 0.61], [0.24, 0.64]],
  passenger_door: [[0.51, 0.37], [0.79, 0.39], [0.77, 0.64], [0.5, 0.61]],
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
