export const STUDIO_STEPS = [
  { id: 1, label: "Add your photo", short: "Photo", next: "Next: confirm vehicle" },
  { id: 2, label: "Confirm your vehicle", short: "Vehicle", next: "Next" },
  { id: 3, label: "Pick your mods", short: "Mods", next: "Next: render & compare" },
  { id: 4, label: "Render & compare", short: "Render", next: "Next: get parts" },
  { id: 5, label: "Get parts & quotes", short: "Parts", next: "Share this look" },
] as const

export type StudioStep = 1 | 2 | 3 | 4 | 5

/** One render applies at most this many selected mods. */
export const MAX_RENDER_MODS = 4

/** Stance first, then wheels and tires, then everything else in the order they were picked. */
export function orderRenderMods<T extends { product: { category: string } }>(mods: T[]) {
  const rank = (category: string) => (category === "stance" ? 0 : category === "wheels" || category === "tires" ? 1 : 2)
  return mods
    .map((mod, index) => ({ mod, index }))
    .sort((a, b) => rank(a.mod.product.category) - rank(b.mod.product.category) || a.index - b.index)
    .map(({ mod }) => mod)
}

/** Catalog mods a render will actually apply. Shop-only lines are quoted, not rendered. */
export function modsIncludedInRender<T extends { product: { category: string; shopItemId?: string } }>(mods: T[]) {
  return orderRenderMods(mods.filter((mod) => !mod.product.shopItemId)).slice(0, MAX_RENDER_MODS)
}

export type FlowState = {
  hasPhoto: boolean
  vehicleConfirmed: boolean
  modCount: number
  hasRender: boolean
  detecting: boolean
}

export const HIGH_CONFIDENCE = 0.6

export type VehicleGuess = {
  kind: "exterior" | "interior"
  vehicleClass: "car" | "motorcycle" | null
  make: string | null
  model: string | null
  year: number | null
  yearMin: number | null
  yearMax: number | null
  trim: string | null
  body: string | null
  color: string | null
  confidence: number
}

export type VehiclePrefill = {
  kind: "exterior" | "interior"
  year: number | null
  make: string
  model: string
  trim: string
  body: string
  color: string
}

export function isHighConfidence(confidence: number) {
  return confidence >= HIGH_CONFIDENCE
}

export function confidenceLabel(confidence: number) {
  const pct = Math.round(Math.min(1, Math.max(0, confidence)) * 100)
  return `${isHighConfidence(confidence) ? "High" : "Low"} confidence · ${pct}%`
}

export function prefillFromDetection(guess: VehicleGuess): VehiclePrefill {
  const high = isHighConfidence(guess.confidence)
  const year = !high
    ? null
    : guess.year ?? (guess.yearMin != null && guess.yearMin === guess.yearMax ? guess.yearMin : null)
  return {
    kind: guess.kind,
    year,
    make: guess.make || "",
    model: guess.model || "",
    trim: high ? guess.trim || "" : "",
    body: high ? guess.body || "" : "",
    color: high ? guess.color || "" : "",
  }
}

export function suggestionLine(guess: VehicleGuess) {
  if (!guess.make && !guess.model) return "We could not tell the vehicle from this photo. Enter it below."
  const high = isHighConfidence(guess.confidence)
  const year = !high
    ? ""
    : guess.year
      ? String(guess.year)
      : guess.yearMin && guess.yearMax && guess.yearMin !== guess.yearMax
        ? `${guess.yearMin}–${guess.yearMax}`
        : guess.yearMin
          ? String(guess.yearMin)
          : ""
  const bits = [high ? guess.color : "", year, guess.make, guess.model, high ? guess.trim : ""].filter(Boolean)
  return `We think this is a ${bits.join(" ")}. Correct?`
}

/** Why a later step cannot be opened yet. Completed and current steps stay open. */
export function enterReason(step: StudioStep, state: FlowState): string | null {
  if (step <= 1) return null
  if (!state.hasPhoto) return "Add a photo or pick your ride first."
  if (step >= 3 && !state.vehicleConfirmed) return "Confirm the vehicle first."
  if (step >= 4 && state.modCount < 1) return "Add at least one mod. Nothing is selected yet."
  if (step >= 5 && !state.hasRender) return "Render the build first."
  return null
}

export function primaryAction(step: StudioStep, state: FlowState): { label: string; disabled: boolean; reason: string | null } {
  const current = STUDIO_STEPS[step - 1]
  if (step === 1) {
    const reason = state.hasPhoto ? null : "Add a photo or pick your ride first."
    return { label: current.next, disabled: Boolean(reason), reason }
  }
  if (step === 2) {
    if (state.detecting) return { label: current.next, disabled: true, reason: "Checking the photo for a vehicle." }
    const reason = state.vehicleConfirmed ? null : "Confirm the vehicle, then tap Next."
    return { label: current.next, disabled: Boolean(reason), reason }
  }
  if (step === 3) {
    const reason = state.modCount > 0 ? null : "Add at least one mod. Nothing is selected yet."
    return { label: nextModsLabel(state.modCount), disabled: Boolean(reason), reason }
  }
  if (step === 4) {
    if (!state.hasRender) {
      const reason = state.modCount < 1 ? "Add at least one mod. Nothing is selected yet." : null
      return { label: "Render this build", disabled: Boolean(reason), reason }
    }
    return { label: current.next, disabled: false, reason: null }
  }
  return { label: current.next, disabled: !state.hasRender, reason: state.hasRender ? null : "Render the build first." }
}

export function nextModsLabel(count: number) {
  if (count <= 0) return "Next: render & compare"
  return `Next: render ${count} ${count === 1 ? "mod" : "mods"}`
}

export function partChip(input: { id: string; brand: string; model: string; category: string; finish?: string; size?: string; text?: string }) {
  const text = (input.text || "").replace(/\s+/g, " ").trim()
  if (input.id.startsWith("custom-")) return text || "Your description"
  if (input.id.startsWith("generic-")) return genericChip(input.model, input.category)
  return [input.brand, input.model, (input.finish || "").trim()].filter(Boolean).join(" ")
}

export function addedLine(chip: string) {
  return `Added: ${chip}`
}

export function tileLine(chips: string[]) {
  if (!chips.length) return "Add"
  const latest = chips[chips.length - 1]
  return chips.length > 1 ? `${latest} +${chips.length - 1}` : latest
}

function genericChip(model: string, category: string) {
  if (category === "wheels" || category === "mwheels") {
    const inches = model.match(/(\d+(?:\.\d+)?)\s*in\b/i)
    const color = model.match(/\b(black|white|gold|silver|bronze|red)\b/i)
    if (inches && color) return `${inches[1]}" ${color[1].toLowerCase()}`
  }
  return model.replace(/\s+in\b/i, '"')
}
