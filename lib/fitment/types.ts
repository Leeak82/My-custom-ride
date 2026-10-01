export type FitmentSpec = {
  source: "wheel-size" | "estimated" | "none"
  boltPattern: string | null
  centerBore: number | null
  /** Factory rim diameters, in inches. */
  diameters: number[]
  /** Non-stock rim diameters from the same lookup. */
  plusDiameters: number[]
  offsetMin: number | null
  offsetMax: number | null
  /** Factory tire sizes, such as 215/55R16. */
  tireSizes: string[]
  /** Plus-size tires from the same lookup. */
  plusTireSizes: string[]
  trim: string | null
  note: string
}

export type FitmentBadge = {
  status: "fits" | "mods" | "wont"
  label: "Fits" | "Fits with spacers or mods" | "Won't fit"
  detail: string
}

export type VehicleFitmentInput = {
  year?: number | null
  make?: string | null
  model?: string | null
  trim?: string | null
  class?: "car" | "motorcycle" | null
}
