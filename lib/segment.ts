import sharp from "sharp"
import { locateTires } from "@/lib/locate"
import { buildEditMask, rasterRegions, type EditMask, type Region } from "@/lib/mask"
import { segmentPhoto, type PhotoSegments } from "@/lib/segment-model"
import { readEnv } from "@/lib/ai/providers"

const PART_HINT: Record<string, string> = {
  wheels: "the wheel faces and tires only, even if they are off-center or partly hidden. Do not include the body, the open door, or the background.",
  glass: "the side and rear glass only. Do not include the open-door cabin, the paint, the lights, or the sky.",
  wrap: "the painted exterior panels only. Exclude wheels, glass, lights, badges, the license plate, the open-door cabin, and the background.",
  stance: "the whole vehicle silhouette, including the wheels. Exclude the background.",
  seats: "both front seat cushions, bolsters, and center inserts. Exclude the dashboard, the center console, the steering wheel, and the glass.",
  steering: "the steering wheel only.",
  ambient: "the interior trim that would catch ambient light. Exclude the view through the glass.",
  bodykit: "the bumpers, side skirts, and fender flares only. Exclude glass, wheels, and the background.",
  lights: "the headlight and taillight housings only. Exclude the paint, grille, and plate.",
  shifter: "the shift knob only.",
  trim: "the door sill and dash trim pieces only.",
  exhaust: "the motorcycle exhaust canister and visible headers only. Exclude the wheel, swingarm, and background.",
  mwheels: "the motorcycle wheel faces and tires only. Exclude the forks, swingarm, and background.",
  graphics: "the graphics on the shrouds, fenders, and number plates only. Exclude the wheels, seat, and background.",
  mlights: "the motorcycle turn signals or lamps named for this edit only. Exclude the paint and the background.",
  mseats: "the motorcycle seat only. Exclude the tank, tail, and background.",
  bars: "the handlebar and risers only. Exclude the tank, wheel, and background.",
  levers: "the clutch or brake lever only. Exclude the bar and the background.",
  screen: "the windscreen only. Exclude the headlight and the body.",
  fairing: "the tail fairing or undertail only. Exclude the wheel, seat, and background.",
  tank: "the tank pad on the fuel tank only. Exclude the seat and the logos outside the pad.",
  paint: "the painted exterior panels only. Exclude wheels, glass, lights, badges, the license plate, and the background.",
  stripes: "the center stripe band on the hood, roof, and deck only. Exclude the rest of the paint.",
  hood: "the hood panel only. Exclude the glass, lights, and fenders.",
  doors: "the door skins only. Exclude the glass, mirrors, and wheels.",
  quarter: "the rear quarter panel only. Exclude the wheel and the glass.",
  rear: "the tailgate or rear panel only. Exclude the lamps, plate, and bumper plastic.",
  fleet: "the painted panels that would carry a fleet graphic. Exclude glass, lights, wheels, badges, and the plate.",
  stitch: "the existing stitch lines on the seats only. Exclude the seat foam shape, door cards, and dash.",
  diamond: "the seat insert centers where a diamond stitch would sit. Exclude bolsters, the wheel, and the dash.",
  inserts: "the center inserts of the seats only. Exclude bolsters, the wheel, and the dash.",
  headliner: "the headliner fabric on the roof only. Exclude the seats, visor hardware, and the view through the glass.",
  floor: "the carpet or floor liners only. Exclude the seats, pedals, console, and the dash.",
  carpet: "the carpet or floor liners only. Exclude the seats, pedals, console, and the dash.",
  cargo: "the trunk or cargo floor only, where a subwoofer box would sit. Exclude the seats, dash, headliner, and the glass.",
  trunk: "the trunk or cargo floor only, where a subwoofer box would sit. Exclude the seats, dash, headliner, and the glass.",
  doorcards: "the door card upholstery only. Exclude the switches, handle, window switches, and the seats.",
  dash: "the dashboard top skin only. Exclude the vents, screen, steering wheel, and the windshield.",
  calipers: "the brake caliper body visible through the spokes only. Exclude the rim, spokes, rotor, tire, and the body.",
  underglow: "the pavement under the car only. Exclude the body, wheels, and the sky.",
}

const INTERIOR_REGIONS = new Set([
  "seats",
  "steering",
  "ambient",
  "shifter",
  "trim",
  "dash",
  "headliner",
  "floor",
  "carpet",
  "doorcards",
  "stitch",
  "diamond",
  "inserts",
  "cargo",
  "trunk",
])

const GEOMETRIC_REGIONS = new Set(["stripes", "hood", "doors", "quarter", "rear"])

const BIKE_REGIONS = new Set([
  "exhaust",
  "mwheels",
  "graphics",
  "mlights",
  "mseats",
  "bars",
  "levers",
  "screen",
  "fairing",
  "tank",
])

type Pix = { r: number; g: number; b: number }

/**
 * Mask for one catalog region. A vision model supplies polygons when an API
 * key is present and IMAGE_PROVIDER is not demo. Otherwise a local pass
 * separates paint, glass, the dark cabin behind an open door, and the tires.
 * A flat photo with nothing to separate falls back to the geometric region.
 */
export async function detectEditMask(image: Buffer, width: number, height: number, regionKey: string): Promise<EditMask> {
  if (regionKey === "calipers") return caliperMask(image, width, height)
  if (regionKey === "underglow") return groundMask(image, width, height)
  const key = regionKey in PART_HINT ? regionKey : "wrap"
  if (key === "wheels" || key === "glass" || key === "wrap" || key === "stance") {
    const segments = await segmentPhoto(image)
    if (segments && coverage(segments.vehicle) > 0.03) {
      const fromModel = await maskFromModel(segments, image, width, height, key)
      if (fromModel && coverage(fromModel.edit) > 0.008) return fromModel
    }
  }
  if (visionEnabled()) {
    const polygons = await visionPolygons(image, key)
    if (polygons) {
      const raster = rasterPolygons(width, height, polygons)
      const cover = coverage(raster.edit)
      const max = key === "wheels" ? 0.35 : key === "glass" || key === "steering" ? 0.45 : 0.8
      if (cover > 0.004 && cover < max) return raster
    }
  }
  const local = await localMask(image, width, height, key)
  if (local && coverage(local.edit) > 0.01) return local
  return buildEditMask(width, height, key)
}

async function maskFromModel(
  segments: PhotoSegments,
  image: Buffer,
  width: number,
  height: number,
  regionKey: string,
): Promise<EditMask | null> {
  const vehicle = await upsample(segments.vehicle, segments.width, segments.height, width, height)
  const glass = await upsample(segments.glass, segments.width, segments.height, width, height)
  if (regionKey === "stance") return vehicle
  if (regionKey === "wheels") return wheelMask(image, width, height)
  if (regionKey === "glass") {
    if (coverage(glass.edit) >= 0.004) return clipToBox(glass, vehicle)
    const holes = await glassHoles(image, vehicle, width, height)
    return holes && coverage(holes.edit) > 0.004 ? holes : null
  }
  const wheels = await wheelMask(image, width, height)
  const edit = new Uint8Array(vehicle.edit)
  const rgb = await sharp(image).resize(width, height, { fit: "fill" }).removeAlpha().raw().toBuffer()
  let lumaSum = 0
  let lumaN = 0
  for (let i = 0; i < edit.length; i++) {
    if (edit[i] < 128) continue
    lumaSum += 0.2126 * rgb[i * 3] + 0.7152 * rgb[i * 3 + 1] + 0.0722 * rgb[i * 3 + 2]
    lumaN += 1
  }
  const mean = lumaN ? lumaSum / lumaN : 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x
      if (glass.edit[index] > 128 || wheels.edit[index] > 128) {
        edit[index] = 0
        continue
      }
      if (mean > 80 && y < height * 0.8) {
        const luma = 0.2126 * rgb[index * 3] + 0.7152 * rgb[index * 3 + 1] + 0.0722 * rgb[index * 3 + 2]
        if (luma < mean * 0.42) edit[index] = 0
      }
    }
  }
  const body = await refineBody({ width, height, edit }, image, width, height)
  return coverage(body.edit) > 0.02 ? body : null
}

async function glassHoles(image: Buffer, vehicle: EditMask, width: number, height: number): Promise<EditMask | null> {
  let minX = width
  let minY = height
  let maxX = 0
  let maxY = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (vehicle.edit[y * width + x] < 128) continue
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  if (maxX <= minX) return null
  const rgb = await sharp(image).resize(width, height, { fit: "fill" }).removeAlpha().raw().toBuffer()
  const edit = new Uint8Array(width * height)
  const padX = (maxX - minX) * 0.06
  const padY = (maxY - minY) * 0.04
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x < minX + padX || x > maxX - padX || y < minY + padY || y > minY + (maxY - minY) * 0.62) continue
      if (vehicle.edit[y * width + x] > 80) continue
      const index = (y * width + x) * 3
      const luma = 0.2126 * rgb[index] + 0.7152 * rgb[index + 1] + 0.0722 * rgb[index + 2]
      if (luma < 70) continue
      edit[y * width + x] = 255
    }
  }
  return { width, height, edit }
}

function clipToBox(mask: EditMask, vehicle: EditMask): EditMask {
  let minX = mask.width
  let minY = mask.height
  let maxX = 0
  let maxY = 0
  for (let y = 0; y < vehicle.height; y++) {
    for (let x = 0; x < vehicle.width; x++) {
      if (vehicle.edit[y * vehicle.width + x] < 128) continue
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  if (maxX <= minX) return mask
  const padX = (maxX - minX) * 0.08
  const padY = (maxY - minY) * 0.08
  const edit = new Uint8Array(mask.edit)
  for (let y = 0; y < mask.height; y++) {
    for (let x = 0; x < mask.width; x++) {
      if (x < minX - padX || x > maxX + padX || y < minY - padY || y > maxY + padY) {
        edit[y * mask.width + x] = 0
      }
    }
  }
  return { width: mask.width, height: mask.height, edit }
}

function visionEnabled() {
  if (readEnv("SEGMENT_VISION") === "0") return false
  if (readEnv("IMAGE_PROVIDER") === "demo" && readEnv("SEGMENT_VISION") !== "1") return false
  return Boolean(readEnv("GEMINI_API_KEY") || readEnv("GOOGLE_API_KEY") || readEnv("OPENAI_API_KEY"))
}

async function localMask(image: Buffer, width: number, height: number, regionKey: string): Promise<EditMask | null> {
  if (regionKey === "mwheels" || regionKey === "wheels") return wheelMask(image, width, height)
  if (BIKE_REGIONS.has(regionKey)) return null
  if (INTERIOR_REGIONS.has(regionKey)) {
    return interiorMask(await readSample(image), width, height, regionKey)
  }
  if (GEOMETRIC_REGIONS.has(regionKey)) return null
  const sample = await readSample(image)
  const labels = labelSample(sample)
  if (!labels) return null
  if (regionKey === "glass") return upsample(labels.glass, sample.gw, sample.gh, width, height)
  if (regionKey === "stance") return upsample(labels.vehicle, sample.gw, sample.gh, width, height)
  const body = await upsample(labels.body, sample.gw, sample.gh, width, height)
  return refineBody(body, image, width, height)
}

export async function caliperRegions(image: Buffer, width: number, height: number): Promise<Region[]> {
  const spots = await locateTires(image, width, height)
  return spots.map((spot) => {
    const inward = spot.x < width * 0.5 ? 1 : -1
    return {
      type: "ellipse" as const,
      cx: (spot.x + inward * spot.r * 0.12) / width,
      cy: (spot.y - spot.r * 0.06) / height,
      rx: Math.max(0.012, (spot.r * 0.22) / width),
      ry: Math.max(0.016, (spot.r * 0.3) / height),
    }
  })
}

/** Lower body and wheels, down to the tire contact. Not the grass past the contact patch. */
export async function lowerVehicleMask(image: Buffer, width: number, height: number) {
  const spots = await locateTires(image, width, height)
  const wheels = await wheelMask(image, width, height)
  const body = await detectEditMask(image, width, height, "wrap")
  const contact = Math.max(...spots.map((spot) => spot.y + spot.r * 0.92))
  const top = Math.min(...spots.map((spot) => spot.y - spot.r * 1.35))
  const left = Math.min(...spots.map((spot) => spot.x - spot.r * 0.15))
  const right = Math.max(...spots.map((spot) => spot.x + spot.r * 0.15))
  const edit = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    if (y < top || y > contact) continue
    for (let x = 0; x < width; x++) {
      if (x < left || x > right) continue
      const index = y * width + x
      if (wheels.edit[index] >= 128 || body.edit[index] >= 128) edit[index] = 255
    }
  }
  if (coverage(edit) < 0.004) return wheels
  return { width, height, edit }
}

/** Small pockets behind the spokes. Not the rim, the tire, or the rotor disc. */
export async function caliperMask(image: Buffer, width: number, height: number) {
  return rasterRegions(width, height, await caliperRegions(image, width, height))
}

/**
 * Pavement under the car, from the rocker line to just past the tire contact.
 * Wheels and painted panels stay locked. A loose vehicle blob is not used here,
 * because it often swallows the ground the glow has to land on.
 */
export async function groundMask(image: Buffer, width: number, height: number) {
  const spots = await locateTires(image, width, height)
  const wheels = await wheelMask(image, width, height)
  const body = await detectEditMask(image, width, height, "wrap")
  const left = Math.min(...spots.map((spot) => spot.x - spot.r * 1.6))
  const right = Math.max(...spots.map((spot) => spot.x + spot.r * 1.6))
  const top = Math.min(...spots.map((spot) => spot.y + spot.r * 0.2))
  const contact = Math.max(...spots.map((spot) => spot.y + spot.r * 0.98))
  const bottom = Math.min(height - 1, contact + Math.round(height * 0.03))
  const band = rasterRegions(width, height, [
    {
      type: "band",
      x: Math.max(0, left / width),
      y: Math.max(0, top / height),
      w: Math.min(1, Math.max(0.05, (right - left) / width)),
      h: Math.max(0.02, (bottom - top) / height),
    },
  ])
  const rgb = await sharp(image).resize(width, height, { fit: "fill" }).removeAlpha().raw().toBuffer()
  const edit = new Uint8Array(band.edit)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x
      if (y > contact) {
        edit[index] = 0
        continue
      }
      if (wheels.edit[index] >= 128 || body.edit[index] >= 128) {
        edit[index] = 0
        continue
      }
      const pixel = index * 3
      const r = rgb[pixel]
      const g = rgb[pixel + 1]
      const b = rgb[pixel + 2]
      if (g > r + 12 && g > b + 8 && g > 36) edit[index] = 0
    }
  }
  return { width, height, edit }
}

/**
 * Side and rear glass. The windshield stays clear except an optional visor strip.
 * The taller glass cap outside the wheel arches is treated as the windshield.
 */
export async function tintMask(image: Buffer, width: number, height: number, visor: boolean) {
  const glass = await detectEditMask(image, width, height, "glass")
  const spots = [...(await locateTires(image, width, height))].sort((a, b) => a.x - b.x)
  const front = spots[0]
  const rear = spots[spots.length - 1]
  const cabinLeft = front.x + front.r * 0.55
  const cabinRight = rear.x - rear.r * 0.55
  let leftTop = height
  let rightTop = height
  let leftCount = 0
  let rightCount = 0
  let glassTop = height
  let glassBottom = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (glass.edit[y * width + x] < 128) continue
      if (y < glassTop) glassTop = y
      if (y > glassBottom) glassBottom = y
      if (x < cabinLeft) {
        leftCount += 1
        if (y < leftTop) leftTop = y
      } else if (x > cabinRight) {
        rightCount += 1
        if (y < rightTop) rightTop = y
      }
    }
  }
  const windshieldLeft = leftTop < rightTop - height * 0.02 || (leftCount > rightCount * 1.4 && leftTop <= rightTop)
  const visorBottom = glassTop + Math.max(2, Math.round(Math.max(1, glassBottom - glassTop) * 0.12))
  const edit = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x
      if (glass.edit[index] < 128) continue
      const endCap = x < cabinLeft || x > cabinRight
      const windshield = endCap && (windshieldLeft ? x < cabinLeft : x > cabinRight)
      if (!windshield) {
        edit[index] = 255
        continue
      }
      if (visor && y <= visorBottom) edit[index] = 255
    }
  }
  if (coverage(edit) >= 0.008) return { width, height, edit }
  // Tall cabins (a RAV4 in a front three-quarter photo) get marked as one windshield and the tint disappears.
  // When side glass is that small, tint the glass that is actually in the frame.
  const rescued = new Uint8Array(width * height)
  const band = glassTop + Math.max(2, Math.round(Math.max(1, glassBottom - glassTop) * 0.12))
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x
      if (glass.edit[index] < 128) continue
      if (!visor && y <= band) continue
      rescued[index] = 255
    }
  }
  if (coverage(rescued) >= 0.003) return { width, height, edit: rescued }
  if (coverage(edit) >= 0.003) return { width, height, edit }
  const top = Math.min(...spots.map((spot) => spot.y - spot.r * 1.7))
  const bottom = Math.min(...spots.map((spot) => spot.y - spot.r * 0.25))
  const fallback = rasterRegions(width, height, [
    {
      type: "band",
      x: Math.max(0, cabinLeft / width),
      y: Math.max(0, top / height),
      w: Math.min(1, Math.max(0.05, (cabinRight - cabinLeft) / width)),
      h: Math.max(0.04, (bottom - top) / height),
    },
  ])
  return fallback
}

/**
 * Everything except the car, so a dusk grade cannot repaint the vehicle.
 * Pixels below the tire contact stay open even when a loose foreground mask
 * called them part of the car. Those pixels are the ground the glow reflects on.
 */
export async function nightMask(image: Buffer, width: number, height: number) {
  const vehicle = await detectEditMask(image, width, height, "stance")
  const body = await detectEditMask(image, width, height, "wrap")
  const wheels = await wheelMask(image, width, height)
  const spots = await locateTires(image, width, height)
  const cut = Math.max(...spots.map((spot) => spot.y + spot.r * 1.02))
  const edit = new Uint8Array(width * height)
  edit.fill(255)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x
      const car =
        wheels.edit[index] >= 128 ||
        body.edit[index] >= 128 ||
        (vehicle.edit[index] >= 128 && y < cut)
      if (car) edit[index] = 0
    }
  }
  return { width, height, edit }
}

async function wheelMask(image: Buffer, width: number, height: number) {
  const spots = await locateTires(image, width, height)
  const regions: Region[] = spots.map((spot) => ({
    type: "ellipse" as const,
    cx: spot.x / width,
    cy: spot.y / height,
    rx: spot.r / width,
    ry: spot.r / height,
  }))
  return rasterRegions(width, height, regions)
}

async function refineBody(mask: EditMask, image: Buffer, width: number, height: number) {
  const spots = await locateTires(image, width, height)
  const wheels = rasterRegions(
    width,
    height,
    spots.map((spot) => ({
      type: "ellipse" as const,
      cx: spot.x / width,
      cy: spot.y / height,
      rx: spot.r / width,
      ry: spot.r / height,
    })),
  )
  const ground = Math.max(...spots.map((spot) => spot.y + spot.r)) + Math.round(height * 0.02)
  const edit = new Uint8Array(mask.edit)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x
      if (y > ground || wheels.edit[index] > 128) edit[index] = 0
    }
  }
  return { width, height, edit }
}

type Sample = { data: Buffer; gw: number; gh: number }

async function readSample(image: Buffer): Promise<Sample> {
  const gw = 160
  const meta = await sharp(image).metadata()
  const width = meta.width || gw
  const height = meta.height || gw
  const gh = Math.max(48, Math.round((gw * height) / width))
  const data = await sharp(image).resize(gw, gh, { fit: "fill" }).removeAlpha().raw().toBuffer()
  return { data, gw, gh }
}

function labelSample(sample: Sample) {
  const { data, gw, gh } = sample
  const count = gw * gh
  const pix = (index: number): Pix => {
    const offset = index * 3
    return { r: data[offset], g: data[offset + 1], b: data[offset + 2] }
  }
  const bg = cornerColor(pix, gw, gh)
  const distances = new Float64Array(count)
  for (let i = 0; i < count; i++) distances[i] = colorDist(pix(i), bg)
  const sorted = Array.from(distances).sort((a, b) => a - b)
  const p90 = sorted[Math.floor(sorted.length * 0.9)] ?? 0
  if (p90 < 22) return null

  const p50 = sorted[Math.floor(sorted.length * 0.5)] ?? 0
  const thresh = Math.max(22, Math.min(52, p50 * 0.45 + 16))
  const foreground = new Uint8Array(count)
  const lumas: number[] = []
  for (let i = 0; i < count; i++) {
    if (distances[i] > thresh) {
      foreground[i] = 1
      lumas.push(luma(pix(i)))
    }
  }
  if (lumas.length < count * 0.04) return null

  const fgLuma = median(lumas)
  const blackCar = fgLuma < 60
  const doorCut = blackCar ? 16 : Math.min(58, fgLuma * 0.38)
  let minX = gw
  let minY = gh
  let maxX = 0
  let maxY = 0
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      if (!foreground[y * gw + x]) continue
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  const boxW = Math.max(1, maxX - minX)
  const boxH = Math.max(1, maxY - minY)

  const paintSamples: Pix[] = []
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const index = y * gw + x
      if (!foreground[index]) continue
      const ny = (y - minY) / boxH
      const value = luma(pix(index))
      if (ny < 0.34 || value <= doorCut || value > 215) continue
      paintSamples.push(pix(index))
    }
  }
  const paint = paintSamples.length > 20 ? medianColor(paintSamples) : bg
  const paintLuma = luma(paint)
  const padX = Math.max(2, boxW * 0.04)
  const padY = Math.max(2, boxH * 0.04)

  const vehicle = new Uint8Array(count)
  const body = new Uint8Array(count)
  const glass = new Uint8Array(count)
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const index = y * gw + x
      const p = pix(index)
      const value = luma(p)
      const ny = (y - minY) / boxH
      const inside =
        x > minX + padX && x < maxX - padX && y > minY + padY && y < maxY - padY
      const skyHole = !foreground[index] && inside && ny > 0.02 && ny < 0.62
      const windowFg =
        foreground[index] === 1 &&
        ny < 0.4 &&
        value > paintLuma + 28 &&
        saturation(p) < 0.35
      if (foreground[index]) vehicle[index] = 255
      if (skyHole || windowFg) {
        glass[index] = 255
        continue
      }
      if (!foreground[index]) continue
      const cabin = !blackCar && ny < 0.82 && value < Math.max(doorCut, paintLuma * 0.62)
      const nearPaint = colorDist(p, paint) < (blackCar ? 42 : 54)
      if (!cabin && nearPaint) body[index] = 255
    }
  }
  return { vehicle, body: keepLarge(body, gw, gh), glass, gw, gh }
}

function keepLarge(mask: Uint8Array, gw: number, gh: number) {
  const seen = new Uint8Array(mask.length)
  const components: number[][] = []
  const stack: number[] = []
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue
    const cells: number[] = []
    stack.push(start)
    seen[start] = 1
    while (stack.length) {
      const index = stack.pop()!
      cells.push(index)
      const x = index % gw
      const y = (index - x) / gw
      const neighbors = [
        x > 0 ? index - 1 : -1,
        x + 1 < gw ? index + 1 : -1,
        y > 0 ? index - gw : -1,
        y + 1 < gh ? index + gw : -1,
      ]
      for (const next of neighbors) {
        if (next < 0 || seen[next] || !mask[next]) continue
        seen[next] = 1
        stack.push(next)
      }
    }
    components.push(cells)
  }
  if (!components.length) return mask
  const largest = components.reduce((best, cells) => Math.max(best, cells.length), 0)
  const floor = Math.max(12, largest * 0.18)
  const kept = new Uint8Array(mask.length)
  for (const cells of components) {
    if (cells.length < floor) continue
    for (const index of cells) kept[index] = 255
  }
  return kept
}

async function interiorMask(sample: Sample, width: number, height: number, regionKey: string) {
  if (regionKey === "steering") {
    const ellipse = steeringEllipse(sample) ?? { type: "ellipse" as const, cx: 0.4, cy: 0.58, rx: 0.2, ry: 0.28 }
    return rasterRegions(width, height, [ellipse])
  }
  const { gw, gh, data } = sample
  const paint = new Uint8Array(gw * gh)
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const nx = (x + 0.5) / gw
      const ny = (y + 0.5) / gh
      const offset = (y * gw + x) * 3
      const tone = 0.2126 * data[offset] + 0.7152 * data[offset + 1] + 0.0722 * data[offset + 2]
      if (tone > 200 && ny < 0.42) continue
      const consoleCol = nx > 0.44 && nx < 0.56 && ny > 0.62
      let on = false
      if (regionKey === "seats") on = ny > 0.34 && ny < 0.96 && !consoleCol
      else if (regionKey === "stitch" || regionKey === "diamond" || regionKey === "inserts") {
        on = ny > 0.4 && ny < 0.88 && nx > 0.18 && nx < 0.82 && !consoleCol
      } else if (regionKey === "dash") on = ny > 0.16 && ny < 0.46 && nx > 0.12 && nx < 0.9 && tone < 190
      else if (regionKey === "trim") {
        const sill = ny > 0.72 && ny < 0.9 && (nx < 0.3 || nx > 0.7)
        const dashTrim = ny > 0.34 && ny < 0.52 && nx > 0.12 && nx < 0.88
        on = sill || dashTrim
      } else if (regionKey === "shifter") {
        const dx = (nx - 0.58) / 0.09
        const dy = (ny - 0.7) / 0.11
        on = dx * dx + dy * dy < 1
      } else if (regionKey === "ambient") {
        on = (ny > 0.32 && ny < 0.5) || (ny > 0.72 && (nx < 0.22 || nx > 0.78 || ny > 0.82))
      } else if (regionKey === "headliner") on = ny < 0.22 && tone < 185
      else if (regionKey === "floor" || regionKey === "carpet") on = ny > 0.78
      else if (regionKey === "doorcards") on = (nx < 0.24 || nx > 0.76) && ny > 0.2 && ny < 0.86
      else if (regionKey === "cargo" || regionKey === "trunk") on = ny > 0.55 && nx > 0.12 && nx < 0.88
      if (on) paint[y * gw + x] = 255
    }
  }
  const mask = await upsample(paint, gw, gh, width, height)
  if (coverage(mask.edit) < 0.012) return null
  return mask
}

/** A dark rim with a lighter center is a steering wheel. Otherwise the caller uses a cabin ellipse. */
function steeringEllipse(sample: Sample): Region | null {
  const { data, gw, gh } = sample
  const toneAt = (x: number, y: number) => {
    const offset = (y * gw + x) * 3
    return 0.2126 * data[offset] + 0.7152 * data[offset + 1] + 0.0722 * data[offset + 2]
  }
  let best = 0
  let bx = 0
  let by = 0
  let br = 0
  const y0 = Math.round(gh * 0.28)
  const y1 = Math.round(gh * 0.78)
  const x0 = Math.round(gw * 0.16)
  const x1 = Math.round(gw * 0.74)
  const radii = [0.07, 0.1, 0.13].map((scale) => Math.max(6, Math.round(gw * scale)))
  for (let y = y0; y < y1; y += 3) {
    for (let x = x0; x < x1; x += 3) {
      for (const radius of radii) {
        if (x - radius < 1 || y - radius < 1 || x + radius >= gw - 1 || y + radius >= gh - 1) continue
        let ring = 0
        let hole = 0
        let outside = 0
        let outsideN = 0
        for (let step = 0; step < 12; step++) {
          const angle = (step / 12) * Math.PI * 2
          const rimX = Math.round(x + Math.cos(angle) * radius)
          const rimY = Math.round(y + Math.sin(angle) * radius)
          ring += toneAt(rimX, rimY)
          hole += toneAt(Math.round(x + Math.cos(angle) * radius * 0.35), Math.round(y + Math.sin(angle) * radius * 0.35))
          const outX = Math.round(x + Math.cos(angle) * radius * 1.6)
          const outY = Math.round(y + Math.sin(angle) * radius * 1.6)
          if (outX > 0 && outY > 0 && outX < gw && outY < gh) {
            outside += toneAt(outX, outY)
            outsideN += 1
          }
        }
        const ringMean = ring / 12
        const holeMean = hole / 12
        const outMean = outsideN ? outside / outsideN : ringMean
        const score = holeMean - ringMean + (outMean - ringMean) * 0.65
        if (score > best) {
          best = score
          bx = x
          by = y
          br = radius
        }
      }
    }
  }
  if (best < 14 || !br) return null
  return {
    type: "ellipse",
    cx: bx / gw,
    cy: by / gh,
    rx: Math.min(0.3, (br * 1.4) / gw),
    ry: Math.min(0.38, (br * 1.55) / gh),
  }
}

function cornerColor(pix: (index: number) => Pix, gw: number, gh: number): Pix {
  const insetX = Math.max(2, Math.round(gw * 0.08))
  const insetY = Math.max(2, Math.round(gh * 0.08))
  const samples: Pix[] = []
  const take = (x0: number, y0: number) => {
    for (let y = y0; y < y0 + insetY; y++) {
      for (let x = x0; x < x0 + insetX; x++) samples.push(pix(y * gw + x))
    }
  }
  take(0, 0)
  take(gw - insetX, 0)
  take(0, gh - insetY)
  take(gw - insetX, gh - insetY)
  return medianColor(samples)
}

function medianColor(samples: Pix[]): Pix {
  return {
    r: median(samples.map((sample) => sample.r)),
    g: median(samples.map((sample) => sample.g)),
    b: median(samples.map((sample) => sample.b)),
  }
}

function median(values: number[]) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

function luma(p: Pix) {
  return 0.2126 * p.r + 0.7152 * p.g + 0.0722 * p.b
}

function saturation(p: Pix) {
  const max = Math.max(p.r, p.g, p.b)
  const min = Math.min(p.r, p.g, p.b)
  return max === 0 ? 0 : (max - min) / max
}

function colorDist(a: Pix, b: Pix) {
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b)
}

async function upsample(small: Uint8Array, sw: number, sh: number, width: number, height: number): Promise<EditMask> {
  const { data, info } = await sharp(Buffer.from(small), {
    raw: { width: sw, height: sh, channels: 1 },
  })
    .resize(width, height, { fit: "fill", kernel: "cubic" })
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const edit = new Uint8Array(width * height)
  const step = info.channels
  for (let i = 0; i < edit.length; i++) edit[i] = data[i * step]
  return { width, height, edit }
}

export function coverage(edit: Uint8Array) {
  let on = 0
  for (const value of edit) if (value >= 128) on += 1
  return edit.length ? on / edit.length : 0
}

function rasterPolygons(width: number, height: number, polygons: Array<Array<[number, number]>>): EditMask {
  const edit = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    const ny = (y + 0.5) / height
    for (let x = 0; x < width; x++) {
      const nx = (x + 0.5) / width
      if (polygons.some((polygon) => pointInPolygon(nx, ny, polygon))) edit[y * width + x] = 255
    }
  }
  return { width, height, edit }
}

function pointInPolygon(x: number, y: number, polygon: Array<[number, number]>) {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]
    const [xj, yj] = polygon[j]
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi
    if (intersect) inside = !inside
  }
  return inside
}

function visionPrompt(regionKey: string) {
  const hint = PART_HINT[regionKey] || PART_HINT.wrap
  return [
    BIKE_REGIONS.has(regionKey)
      ? "You segment one motorcycle photo for an image edit."
      : "You segment one car photo for an image edit.",
    `Return JSON only: {"polygons":[[[x,y],[x,y],...]]}.`,
    "Coordinates are normalized from 0 to 1, origin at the top left. Each polygon has 4 to 24 points and traces the visible outline.",
    `Mark ${hint}`,
    "Use several polygons when the part is split, such as two wheels or several windows.",
    "If the part is not visible, return {\"polygons\":[]}.",
  ].join(" ")
}

async function visionPolygons(image: Buffer, regionKey: string) {
  try {
    const gemini = readEnv("GEMINI_API_KEY") || readEnv("GOOGLE_API_KEY")
    if (gemini) {
      const parsed = await geminiPolygons(image, regionKey, gemini)
      if (parsed) return parsed
    }
    const openai = readEnv("OPENAI_API_KEY")
    if (openai) return await openaiPolygons(image, regionKey, openai)
  } catch (error) {
    console.warn(JSON.stringify({ event: "segment_vision_failed", message: String(error) }))
  }
  return null
}

async function geminiPolygons(image: Buffer, regionKey: string, key: string) {
  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      signal: AbortSignal.timeout(25_000),
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              { text: visionPrompt(regionKey) },
              { inlineData: { mimeType: "image/jpeg", data: image.toString("base64") } },
            ],
          },
        ],
        generationConfig: { responseMimeType: "application/json", temperature: 0 },
      }),
    },
  )
  if (!response.ok) return null
  const payload = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
  }
  const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("") || ""
  return parsePolygons(text)
}

async function openaiPolygons(image: Buffer, regionKey: string, key: string) {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(25_000),
    body: JSON.stringify({
      model: "gpt-4.1-mini",
      response_format: { type: "json_object" },
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: visionPrompt(regionKey) },
            {
              type: "image_url",
              image_url: { url: `data:image/jpeg;base64,${image.toString("base64")}` },
            },
          ],
        },
      ],
    }),
  })
  if (!response.ok) return null
  const payload = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> }
  return parsePolygons(payload.choices?.[0]?.message?.content || "")
}

function parsePolygons(text: string) {
  const start = text.indexOf("{")
  const end = text.lastIndexOf("}")
  if (start < 0 || end <= start) return null
  const parsed = JSON.parse(text.slice(start, end + 1)) as { polygons?: unknown }
  if (!Array.isArray(parsed.polygons)) return null
  const polygons: Array<Array<[number, number]>> = []
  for (const polygon of parsed.polygons.slice(0, 8)) {
    if (!Array.isArray(polygon) || polygon.length < 3 || polygon.length > 24) continue
    const points: Array<[number, number]> = []
    for (const point of polygon) {
      if (!Array.isArray(point) || point.length < 2) return null
      const x = Number(point[0])
      const y = Number(point[1])
      if (!Number.isFinite(x) || !Number.isFinite(y) || x < -0.02 || x > 1.02 || y < -0.02 || y > 1.02) return null
      points.push([Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))])
    }
    polygons.push(points)
  }
  return polygons.length ? polygons : null
}
