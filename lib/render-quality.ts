export type RenderQualityChoice = "sd" | "hd"

export type DeviceHints = {
  deviceMemory?: number | null
  hardwareConcurrency?: number | null
  effectiveType?: string | null
  saveData?: boolean | null
  downlink?: number | null
}

function lowMemory(value: number | null | undefined) {
  return typeof value === "number" && value > 0 && value <= 4
}

function slowLink(hints: DeviceHints) {
  if (hints.saveData) return true
  const type = (hints.effectiveType || "").toLowerCase()
  if (type === "slow-2g" || type === "2g" || type === "3g") return true
  return typeof hints.downlink === "number" && hints.downlink > 0 && hints.downlink < 1.5
}

/** SD when the device or the connection looks limited. Missing hints stay on HD. */
export function defaultRenderQuality(hints: DeviceHints): RenderQualityChoice {
  if (slowLink(hints) || lowMemory(hints.deviceMemory) || lowMemory(hints.hardwareConcurrency)) return "sd"
  return "hd"
}

export function readDeviceQuality(nav?: {
  deviceMemory?: number
  hardwareConcurrency?: number
  connection?: { effectiveType?: string; saveData?: boolean; downlink?: number } | null
} | null) {
  return defaultRenderQuality({
    deviceMemory: nav?.deviceMemory,
    hardwareConcurrency: nav?.hardwareConcurrency,
    effectiveType: nav?.connection?.effectiveType,
    saveData: nav?.connection?.saveData,
    downlink: nav?.connection?.downlink,
  })
}

/**
 * HD only when the plan already includes it and the rider asked for it.
 * Choosing SD or HD does not change how many renders a credit buys.
 */
export function resolveRenderHd(input: { entitledHd: boolean; choice?: RenderQualityChoice | null }) {
  if (!input.entitledHd) return false
  if (input.choice === "sd") return false
  return true
}

export function cacheUsesHd(input: { planHd: boolean; introRemaining: number; choice?: RenderQualityChoice | null }) {
  if (input.introRemaining > 0 || !input.planHd) return false
  return input.choice !== "sd"
}

/** One SD attempt after HD fails. An aborted job is not tried again. The same credit covers both. */
export async function withHdFallback<T>(
  hd: boolean,
  run: (hd: boolean) => Promise<T>,
  aborted?: () => Promise<boolean>,
): Promise<{ value: T; hd: boolean; fellBack: boolean }> {
  try {
    return { value: await run(hd), hd, fellBack: false }
  } catch (error) {
    if (!hd || (aborted && (await aborted()))) throw error
    return { value: await run(false), hd: false, fellBack: true }
  }
}
