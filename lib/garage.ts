import fs from "fs"
import type { RenderOptions, VehicleQuery } from "@/lib/catalog"
import { getProduct, normalizeOptions, productTitle } from "@/lib/catalog"
import { prisma } from "@/lib/db"
import { estimateLabel } from "@/lib/estimate"
import type { GarageBuild, GaragePart, GarageQuote, GarageVehicle } from "@/lib/garage-types"
import { leadStatusLabel } from "@/lib/lead-status"
import { renderPath, vehiclePhotoPath } from "@/lib/paths"
import { JobError } from "@/lib/render-job"

type RenderRow = {
  id: string
  userId: string | null
  deviceId: string
  uploadId: string
  parentRenderId: string | null
  category: string
  productId: string
  label: string
  optionLabel: string
  optionsJson: string
  prompt: string
  provider: string
  model: string
  demo: boolean
  qaJson: string
  attempts: number
  watermarked: boolean
  imagePath: string
  displayPath: string
  shareToken: string | null
  carLabel: string | null
  title: string | null
  photoKind: string
  entitlement: string
  commercial: boolean
  shopSlug: string | null
  createdAt: Date
}

const YEAR_MIN = 1950

export function cleanVehicleInput(input: { year?: unknown; make?: unknown; model?: unknown; trim?: unknown }) {
  const make = typeof input.make === "string" ? input.make.trim() : ""
  const model = typeof input.model === "string" ? input.model.trim() : ""
  const trim = typeof input.trim === "string" ? input.trim.trim() : ""
  if (make.length < 2 || make.length > 40) throw new JobError(400, "bad_vehicle", "Add the make.")
  if (model.length < 1 || model.length > 40) throw new JobError(400, "bad_vehicle", "Add the model.")
  if (trim.length > 40) throw new JobError(400, "bad_vehicle", "Keep the trim short.")
  let year: number | null = null
  if (input.year !== undefined && input.year !== null && input.year !== "") {
    const parsed = Number(input.year)
    const max = new Date().getFullYear() + 1
    if (!Number.isInteger(parsed) || parsed < YEAR_MIN || parsed > max) {
      throw new JobError(400, "bad_vehicle", `Use a year from ${YEAR_MIN} to ${max}.`)
    }
    year = parsed
  }
  return { year, make, model, trim }
}

export function cleanBuildTitle(title: unknown) {
  const clean = typeof title === "string" ? title.trim().slice(0, 80) : ""
  if (!clean) throw new JobError(400, "bad_title", "Add a name for this build.")
  return clean
}

function readOptions(raw: string): { options: RenderOptions; vehicle: VehicleQuery | null } {
  try {
    const parsed = JSON.parse(raw) as RenderOptions & { _vehicle?: VehicleQuery }
    const vehicle = parsed._vehicle && typeof parsed._vehicle === "object" ? parsed._vehicle : null
    const options = { ...parsed }
    delete options._vehicle
    return { options, vehicle }
  } catch {
    return { options: {}, vehicle: null }
  }
}

function chainOf(leaf: RenderRow, rows: RenderRow[]) {
  const byId = new Map(rows.map((row) => [row.id, row]))
  const parts: RenderRow[] = []
  const seen = new Set<string>()
  let current: RenderRow | undefined = leaf
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    parts.push(current)
    current = current.parentRenderId ? byId.get(current.parentRenderId) : undefined
  }
  return parts.reverse()
}

function displayTitle(leaf: RenderRow, parts: RenderRow[]) {
  if (leaf.title?.trim()) return leaf.title.trim()
  if (leaf.carLabel?.trim()) return leaf.carLabel.trim()
  const names = parts.map((part) => part.label).filter(Boolean)
  return names.join(", ") || "Saved build"
}

async function toBuild(leaf: RenderRow, rows: RenderRow[]): Promise<GarageBuild> {
  const chain = chainOf(leaf, rows)
  const upload = await prisma.upload.findUnique({ where: { id: leaf.uploadId } })
  const parts: GaragePart[] = chain.map((row) => {
    const stored = readOptions(row.optionsJson)
    const product = getProduct(row.productId)
    return {
      renderId: row.id,
      productId: row.productId,
      label: row.optionLabel ? `${row.label} (${row.optionLabel})` : row.label,
      option: row.optionLabel,
      priceNote: product?.feedPrice || product?.priceNote || null,
      options: product ? normalizeOptions(product, stored.options) : stored.options,
    }
  })
  const vehicle = [...chain].reverse().map((row) => readOptions(row.optionsJson).vehicle).find(Boolean) ?? null
  return {
    id: leaf.id,
    title: displayTitle(leaf, chain),
    carLabel: leaf.carLabel,
    createdAt: leaf.createdAt.toISOString(),
    beforeUrl: `/api/uploads/${leaf.uploadId}`,
    afterUrl: `/api/media/${leaf.id}`,
    downloadUrl: `/api/media/${leaf.id}?download=1`,
    upload: {
      id: leaf.uploadId,
      url: `/api/uploads/${leaf.uploadId}`,
      kind: upload?.kind || leaf.photoKind,
      width: upload?.width || 0,
      height: upload?.height || 0,
    },
    shareToken: leaf.shareToken,
    photoKind: leaf.photoKind,
    vehicle,
    parts,
    estimateLabel: estimateLabel(parts.map((part) => part.priceNote)),
  }
}

export async function listBuilds(userId: string) {
  const rows = await prisma.render.findMany({ where: { userId }, orderBy: { createdAt: "desc" } })
  const parentIds = new Set(rows.map((row) => row.parentRenderId).filter((id): id is string => Boolean(id)))
  const leaves = rows.filter((row) => !parentIds.has(row.id))
  return Promise.all(leaves.map((leaf) => toBuild(leaf, rows)))
}

export async function getBuild(userId: string, id: string) {
  const rows = await prisma.render.findMany({ where: { userId } })
  const leaf = rows.find((row) => row.id === id)
  if (!leaf) throw new JobError(404, "missing_build", "That build is not on this account.")
  return toBuild(leaf, rows)
}

export async function renameBuild(userId: string, id: string, title: unknown) {
  const clean = cleanBuildTitle(title)
  const updated = await prisma.render.updateMany({ where: { id, userId }, data: { title: clean } })
  if (!updated.count) throw new JobError(404, "missing_build", "That build is not on this account.")
  return getBuild(userId, id)
}

function removeFile(file: string) {
  if (!file || file === "pending") return
  fs.rmSync(file, { force: true })
}

export async function deleteBuild(userId: string, id: string) {
  const rows = await prisma.render.findMany({ where: { userId } })
  const target = rows.find((row) => row.id === id)
  if (!target) throw new JobError(404, "missing_build", "That build is not on this account.")
  if (rows.some((row) => row.parentRenderId === id)) {
    throw new JobError(409, "build_in_use", "A newer build still uses this step.")
  }
  const removing = new Set<string>([id])
  let parentId = target.parentRenderId
  while (parentId) {
    const stillUsed = rows.some((row) => row.parentRenderId === parentId && !removing.has(row.id))
    if (stillUsed) break
    const parent = rows.find((row) => row.id === parentId)
    if (!parent) break
    removing.add(parent.id)
    parentId = parent.parentRenderId
  }
  const ids = [...removing]
  await prisma.lead.updateMany({ where: { renderId: { in: ids } }, data: { renderId: null } })
  for (const row of rows.filter((item) => removing.has(item.id))) {
    removeFile(row.imagePath)
    removeFile(row.displayPath)
  }
  await prisma.render.deleteMany({ where: { id: { in: ids }, userId } })
  return { deleted: ids.length }
}

export async function duplicateBuild(userId: string, deviceId: string, id: string) {
  const rows = await prisma.render.findMany({ where: { userId }, orderBy: { createdAt: "asc" } })
  const leaf = rows.find((row) => row.id === id)
  if (!leaf) throw new JobError(404, "missing_build", "That build is not on this account.")
  const chain = chainOf(leaf, rows)
  for (const row of chain) {
    if (!fs.existsSync(row.displayPath) || !fs.existsSync(row.imagePath)) {
      throw new JobError(404, "missing_file", "That preview file is missing, so it can't be copied.")
    }
  }
  const idMap = new Map<string, string>()
  let created = 0
  try {
    for (const row of chain) {
      const copy = await prisma.render.create({
        data: {
          deviceId,
          userId,
          uploadId: row.uploadId,
          parentRenderId: row.parentRenderId ? idMap.get(row.parentRenderId) ?? null : null,
          category: row.category,
          productId: row.productId,
          label: row.label,
          optionLabel: row.optionLabel,
          optionsJson: row.optionsJson,
          prompt: row.prompt,
          provider: row.provider,
          model: row.model,
          demo: row.demo,
          costUsd: 0,
          qaJson: row.qaJson,
          attempts: row.attempts,
          watermarked: row.watermarked,
          imagePath: "pending",
          displayPath: "pending",
          carLabel: row.carLabel,
          title: row.id === leaf.id ? `Copy of ${displayTitle(leaf, chain)}`.slice(0, 80) : row.title,
          photoKind: row.photoKind,
          entitlement: row.entitlement,
          commercial: row.commercial,
          shopSlug: row.shopSlug,
        },
      })
      const imagePath = renderPath(copy.id, "clean")
      const displayPath = renderPath(copy.id, "display")
      fs.copyFileSync(row.imagePath, imagePath)
      fs.copyFileSync(row.displayPath, displayPath)
      await prisma.render.update({ where: { id: copy.id }, data: { imagePath, displayPath } })
      idMap.set(row.id, copy.id)
      created += 1
    }
  } catch (error) {
    const ids = [...idMap.values()]
    if (ids.length) {
      const copies = await prisma.render.findMany({ where: { id: { in: ids } } })
      for (const copy of copies) {
        removeFile(copy.imagePath)
        removeFile(copy.displayPath)
      }
      await prisma.render.deleteMany({ where: { id: { in: ids } } })
    }
    if (error instanceof JobError) throw error
    throw new JobError(500, "duplicate_failed", "Could not copy that build.")
  }
  const newId = idMap.get(leaf.id)
  if (!newId || created < 1) throw new JobError(500, "duplicate_failed", "Could not copy that build.")
  return getBuild(userId, newId)
}

function vehicleDto(row: {
  id: string
  year: number | null
  make: string
  model: string
  trim: string
  photoPath: string | null
  createdAt: Date
}): GarageVehicle {
  return {
    id: row.id,
    year: row.year,
    make: row.make,
    model: row.model,
    trim: row.trim,
    photoUrl: row.photoPath && fs.existsSync(row.photoPath) ? `/api/garage/vehicles/${row.id}/photo` : null,
    createdAt: row.createdAt.toISOString(),
  }
}

export async function listVehicles(userId: string) {
  const rows = await prisma.vehicle.findMany({ where: { userId }, orderBy: { createdAt: "desc" } })
  return rows.map(vehicleDto)
}

export async function createVehicle(userId: string, input: { year?: unknown; make?: unknown; model?: unknown; trim?: unknown }) {
  const data = cleanVehicleInput(input)
  const row = await prisma.vehicle.create({ data: { userId, ...data } })
  return vehicleDto(row)
}

export async function updateVehicle(
  userId: string,
  id: string,
  input: { year?: unknown; make?: unknown; model?: unknown; trim?: unknown },
) {
  const data = cleanVehicleInput(input)
  const updated = await prisma.vehicle.updateMany({ where: { id, userId }, data })
  if (!updated.count) throw new JobError(404, "missing_vehicle", "That vehicle is not on this account.")
  const row = await prisma.vehicle.findFirst({ where: { id, userId } })
  if (!row) throw new JobError(404, "missing_vehicle", "That vehicle is not on this account.")
  return vehicleDto(row)
}

export async function deleteVehicle(userId: string, id: string) {
  const row = await prisma.vehicle.findFirst({ where: { id, userId } })
  if (!row) throw new JobError(404, "missing_vehicle", "That vehicle is not on this account.")
  removeFile(row.photoPath || "")
  await prisma.vehicle.delete({ where: { id: row.id } })
  return { ok: true }
}

export async function saveVehiclePhoto(userId: string, id: string, jpeg: Buffer) {
  const row = await prisma.vehicle.findFirst({ where: { id, userId } })
  if (!row) throw new JobError(404, "missing_vehicle", "That vehicle is not on this account.")
  const file = vehiclePhotoPath(row.id)
  fs.writeFileSync(file, jpeg)
  const saved = await prisma.vehicle.update({ where: { id: row.id }, data: { photoPath: file } })
  return vehicleDto(saved)
}

export async function listQuotes(userId: string): Promise<GarageQuote[]> {
  const rows = await prisma.lead.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 50 })
  return rows.map((row) => {
    let mods = ""
    try {
      const parsed = JSON.parse(row.modsJson) as Array<{ label?: string; option?: string }>
      mods = parsed
        .map((mod) => [mod.label, mod.option].filter(Boolean).join(" "))
        .filter(Boolean)
        .join(", ")
    } catch {
      mods = ""
    }
    return {
      id: row.id,
      car: row.car,
      status: row.status,
      statusLabel: leadStatusLabel(row.status),
      shopSlug: row.shopSlug,
      mods,
      createdAt: row.createdAt.toISOString(),
      renderId: row.renderId,
    }
  })
}

export function fallbackBuildTitle(carLabel: string | null | undefined, productId: string) {
  const car = carLabel?.trim()
  if (car) return car.slice(0, 80)
  const product = getProduct(productId)
  return (product ? productTitle(product) : "Saved build").slice(0, 80)
}
