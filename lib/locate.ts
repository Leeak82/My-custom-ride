import sharp from "sharp"

export type TireSpot = { x: number; y: number; r: number }

/** Dark masses in the lower band. Falls back to a pair of typical axle positions. */
export async function locateTires(image: Buffer, width: number, height: number): Promise<TireSpot[]> {
  return (await scanTires(image, width, height)).spots
}

/** False when the spots are the axle fallback, not dark masses in the photo. */
export async function tiresResolved(image: Buffer, width: number, height: number) {
  return (await scanTires(image, width, height)).resolved
}

async function scanTires(image: Buffer, width: number, height: number): Promise<{ spots: TireSpot[]; resolved: boolean }> {
  const gw = 140
  const gh = Math.max(48, Math.round((gw * height) / width))
  const gray = await sharp(image).resize(gw, gh, { fit: "fill" }).grayscale().raw().toBuffer()
  const y0 = Math.floor(gh * 0.6)
  const col = new Float64Array(gw)
  const ysum = new Float64Array(gw)
  const ycount = new Float64Array(gw)
  for (let y = y0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const v = gray[y * gw + x]
      if (v < 78) {
        col[x] += 78 - v
        ysum[x] += y
        ycount[x] += 1
      }
    }
  }
  const smooth = new Float64Array(gw)
  for (let x = 0; x < gw; x++) {
    let sum = 0
    for (let k = -4; k <= 4; k++) sum += col[Math.min(gw - 1, Math.max(0, x + k))]
    smooth[x] = sum
  }
  const max = Math.max(...smooth)
  const fallback = [
    { x: Math.round(width * 0.28), y: Math.round(height * 0.78), r: Math.round(Math.min(width, height) * 0.1) },
    { x: Math.round(width * 0.74), y: Math.round(height * 0.78), r: Math.round(Math.min(width, height) * 0.1) },
  ]
  if (max < 40) return { spots: fallback, resolved: false }

  const thresh = max * 0.42
  const runs: Array<{ start: number; end: number; mass: number }> = []
  let start = -1
  for (let x = 0; x <= gw; x++) {
    const on = x < gw && smooth[x] >= thresh
    if (on && start < 0) start = x
    if (!on && start >= 0) {
      let mass = 0
      for (let i = start; i < x; i++) mass += smooth[i]
      runs.push({ start, end: x - 1, mass })
      start = -1
    }
  }
  runs.sort((a, b) => b.mass - a.mass)
  const chosen = runs.filter((run) => run.end - run.start > 2).slice(0, 2)
  if (!chosen.length) return { spots: fallback, resolved: false }

  const spots: TireSpot[] = []
  const ordered = [...chosen].sort((a, b) => a.start - b.start)
  for (const run of ordered) {
    const wide = run.end - run.start > gw * 0.38
    const slices = wide
      ? [
          [run.start, Math.round(run.start + (run.end - run.start) * 0.28)],
          [Math.round(run.start + (run.end - run.start) * 0.72), run.end],
        ]
      : [[run.start, run.end]]
    for (const [a, b] of slices) {
      let mass = 0
      let xmass = 0
      let ymass = 0
      let yn = 0
      for (let x = a; x <= b; x++) {
        mass += smooth[x]
        xmass += smooth[x] * x
        if (ycount[x]) {
          ymass += ysum[x] / ycount[x]
          yn += 1
        }
      }
      const nx = mass ? xmass / mass : (a + b) / 2
      const ny = yn ? ymass / yn : gh * 0.82
      spots.push({
        x: Math.round(((nx + 0.5) / gw) * width),
        y: Math.round(((ny + 0.5) / gh) * height),
        r: Math.round(Math.min(width, height) * (wide ? 0.09 : 0.1)),
      })
    }
  }
  const unique = spots.filter((spot, index) => spots.findIndex((other) => Math.abs(other.x - spot.x) < width * 0.12) === index)
  return unique.length >= 2
    ? { spots: unique.slice(0, 2), resolved: true }
    : { spots: fallback, resolved: false }
}

