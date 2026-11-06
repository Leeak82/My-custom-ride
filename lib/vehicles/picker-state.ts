export type PickerFields = {
  year: string
  make: string
  model: string
  trim: string
  trimsLoading: boolean
}

export const emptyPicker: PickerFields = {
  year: "",
  make: "",
  model: "",
  trim: "",
  trimsLoading: false,
}

export type PickerAction =
  | { type: "year"; year: string }
  | { type: "make"; make: string }
  | { type: "model"; model: string }
  | { type: "brand"; make: string }
  | { type: "brand-model"; model: string }
  | { type: "brand-year"; year: string }
  | { type: "trim"; trim: string }
  | { type: "decoded"; year: string; make: string; model: string; trim: string }
  | { type: "trims-ready" }
  | { type: "reset" }

/** Year keeps the make. Model clears the previous trim before the next list arrives. */
export function pickerReducer(state: PickerFields, action: PickerAction): PickerFields {
  switch (action.type) {
    case "year":
      return { ...state, year: action.year, model: "", trim: "", trimsLoading: false }
    case "brand":
      return { ...state, make: action.make, model: "", year: "", trim: "", trimsLoading: false }
    case "brand-model":
      return { ...state, model: action.model, year: "", trim: "", trimsLoading: false }
    case "brand-year":
      return { ...state, year: action.year, trim: "", trimsLoading: Boolean(action.year) }
    case "make":
      return { ...state, make: action.make, model: "", trim: "", trimsLoading: false }
    case "model":
      return { ...state, model: action.model, trim: "", trimsLoading: Boolean(action.model) }
    case "trim":
      return { ...state, trim: action.trim }
    case "decoded":
      return {
        year: action.year,
        make: action.make,
        model: action.model,
        trim: action.trim,
        trimsLoading: false,
      }
    case "trims-ready":
      return { ...state, trimsLoading: false }
    case "reset":
      return emptyPicker
    default:
      return state
  }
}

export function catalogReady(state: Pick<PickerFields, "year" | "make" | "model">) {
  return Boolean(state.year && state.make && state.model)
}

export function trimMenuLabel(input: { loading: boolean; count: number }) {
  if (input.loading) return "Loading trims…"
  if (input.count > 0) return "Trim (optional)"
  return "No trim list for this model"
}

export function missingSampleCopy(body: string) {
  if (!body || body === "unknown") return "No sample photo for this vehicle. Upload a photo of yours."
  const label = body === "van" ? "minivan" : body
  return `No sample photo for a ${label}. Upload a photo of yours.`
}

/** Empty and 0 are missing. A cleared year must not save as year 0. */
export function parseVehicleYear(value: unknown): number | null {
  if (typeof value === "number") {
    if (!Number.isInteger(value) || value < 1950 || value > 2100) return null
    return value
  }
  const text = String(value ?? "").trim()
  if (!/^\d{4}$/.test(text)) return null
  const year = Number(text)
  if (year < 1950 || year > 2100) return null
  return year
}
