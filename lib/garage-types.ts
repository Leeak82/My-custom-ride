import type { RenderOptions, VehicleQuery } from "@/lib/catalog"
import type { CreditSnapshot } from "@/lib/dto"

export type GaragePart = {
  renderId: string
  productId: string
  label: string
  option: string
  priceNote: string | null
  options: RenderOptions
}

export type GarageVersion = {
  id: string
  label: string
  afterUrl: string
  downloadUrl: string
}

export type GarageBuild = {
  id: string
  title: string
  carLabel: string | null
  createdAt: string
  beforeUrl: string
  afterUrl: string
  downloadUrl: string
  upload: { id: string; url: string; kind: string; width: number; height: number }
  shareToken: string | null
  photoKind: string
  vehicle: VehicleQuery | null
  parts: GaragePart[]
  estimateLabel: string
  versions: GarageVersion[]
}

export type GarageVehicle = {
  id: string
  year: number | null
  make: string
  model: string
  trim: string
  photoUrl: string | null
  createdAt: string
}

export type GarageQuote = {
  id: string
  car: string
  status: string
  statusLabel: string
  shopSlug: string | null
  shopName?: string | null
  mods: string
  createdAt: string
  renderId: string | null
}

export type GarageAccount = {
  email: string
  name: string | null
  credits: CreditSnapshot
  paymentsOpen: boolean
}
