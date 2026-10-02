import { getProduct, normalizeOptions, type PhotoKind, type RenderOptions, type VehicleQuery } from "@/lib/catalog"
import type { StudioStep } from "@/lib/studio-flow"

export const STUDIO_DRAFT_KEY = "mcr-studio-draft"

export type StudioDraftUpload = {
  id: string
  url: string
  kind: PhotoKind
  width: number
  height: number
}

export type StudioDraft = {
  step: StudioStep
  kind: PhotoKind
  upload: StudioDraftUpload
  vehicle: VehicleQuery | null
  vehicleConfirmed: boolean
  fields: { year: string; make: string; model: string; trim: string }
  mods: { productId: string; options: RenderOptions }[]
  carLabel: string
  photoNote?: string
}

export function serializeStudioDraft(draft: StudioDraft) {
  return JSON.stringify(draft)
}

export function parseStudioDraft(raw: string | null): StudioDraft | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<StudioDraft>
    if (!value.upload || typeof value.upload.id !== "string" || typeof value.upload.url !== "string") return null
    if (value.upload.kind !== "exterior" && value.upload.kind !== "interior") return null
    const mods = Array.isArray(value.mods)
      ? value.mods.flatMap((mod) => {
          if (!mod || typeof mod.productId !== "string" || !getProduct(mod.productId)) return []
          const product = getProduct(mod.productId)
          if (!product) return []
          return [{ productId: mod.productId, options: normalizeOptions(product, mod.options) }]
        })
      : []
    const step = value.step
    const allowed: StudioStep[] = mods.length ? [1, 2, 3, 4] : [1, 2]
    const nextStep = allowed.includes(step as StudioStep) ? (step as StudioStep) : mods.length ? 3 : 1
    const fields = value.fields && typeof value.fields === "object" ? value.fields : { year: "", make: "", model: "", trim: "" }
    return {
      step: nextStep,
      kind: value.kind === "interior" ? "interior" : "exterior",
      upload: {
        id: value.upload.id,
        url: value.upload.url,
        kind: value.upload.kind,
        width: Number(value.upload.width) || 0,
        height: Number(value.upload.height) || 0,
      },
      vehicle: value.vehicle && typeof value.vehicle === "object" ? value.vehicle : null,
      vehicleConfirmed: Boolean(value.vehicleConfirmed && value.vehicle?.make && value.vehicle?.model),
      fields: {
        year: typeof fields.year === "string" ? fields.year : "",
        make: typeof fields.make === "string" ? fields.make : "",
        model: typeof fields.model === "string" ? fields.model : "",
        trim: typeof fields.trim === "string" ? fields.trim : "",
      },
      mods,
      carLabel: typeof value.carLabel === "string" ? value.carLabel.slice(0, 80) : "",
      photoNote: typeof value.photoNote === "string" ? value.photoNote.slice(0, 180) : "",
    }
  } catch {
    return null
  }
}
