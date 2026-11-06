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
  /** Recorded rim widths, in inches. Null until a lookup includes them. */
  widthMin: number | null
  widthMax: number | null
  /** Factory tire sizes, such as 215/55R16. */
  tireSizes: string[]
  /** Plus-size tires from the same lookup. */
  plusTireSizes: string[]
  trim: string | null
  note: string
}

export type FitmentCheckState = "pass" | "missing" | "mismatch"

export type FitmentCheck = {
  id: "bolt" | "bore" | "diameter" | "width" | "offset"
  label: string
  state: FitmentCheckState
  note: string
}

/** Wheel center bore and offset, when the catalog or the rider supplied them. */
export type WheelFitInput = {
  centerBore?: number | null
  offset?: number | null
}

export type FitmentBadge = {
  status: "fits" | "partial" | "mods" | "wont"
  label: string
  detail: string
  checks: FitmentCheck[]
}

export type VehicleFitmentInput = {
  year?: number | null
  make?: string | null
  model?: string | null
  trim?: string | null
  class?: "car" | "motorcycle" | null
}
