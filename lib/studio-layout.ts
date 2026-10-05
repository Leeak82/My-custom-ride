/** A cabin the user already marked interior should not keep an exterior "front" angle. */
export function detectionForUpload<T extends { kind: string; angle: string; headOn: boolean }>(
  uploadKind: "exterior" | "interior",
  detection: T,
): T {
  if (uploadKind !== "interior") return detection
  return { ...detection, kind: "interior", angle: "unknown", headOn: false }
}

/** Mobile shows the picker first. Desktop keeps the sample tiles first. */
export const MOBILE_PICKER_FIRST = "order-1 lg:order-2"
export const MOBILE_SAMPLES_SECOND = "order-2 lg:order-1"

/** Clears the fixed Parts / Render / Look bar on a phone. */
export const MOBILE_BAR_CLEARANCE = "pb-28 lg:pb-6"

export function lookTitle(mods: Array<{ label: string }>) {
  const labels = mods.map((mod) => mod.label.trim()).filter(Boolean)
  if (!labels.length) return "This look"
  return labels.join(" · ")
}

export function compareSource(input: {
  beforeUrl: string
  originalUrl: string
  parentRenderId: string | null
  compareOriginal: boolean
}) {
  const previous = Boolean(input.parentRenderId && !input.compareOriginal)
  return {
    url: previous ? input.beforeUrl : input.originalUrl,
    label: previous ? "Previous step" : "Original",
  }
}

export function sliderIdentity(renderId: string, beforeUrl: string) {
  return `${renderId}|${beforeUrl}`
}
