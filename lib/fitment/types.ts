export type FitmentSpec = {
  source: "wheel-size" | "estimated" | "none"
  boltPattern: string | null
  centerBore: number | null
  diameters: number[]
  offsetMin: number | null
  offsetMax: number | null
  note: string
}

export type FitmentBadge = {
  status: "fits" | "check" | "wont"
  label: "Fits" | "Check with shop" | "Won't fit"
  detail: string
}

export type VehicleFitmentInput = {
  year?: number | null
  make?: string | null
  model?: string | null
}
