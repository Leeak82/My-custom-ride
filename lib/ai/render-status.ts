export type RenderStatus = "ok" | "degraded"

export const RENDER_DEGRADED_MESSAGE = "Renders are paused for a few minutes while we fix a provider issue. Your free render is saved."
const DEGRADED_MS = 10 * 60 * 1000

type RenderStatusState = { degradedUntil: number }
const globalStatus = globalThis as typeof globalThis & { __mcrRenderStatus?: RenderStatusState }
const state = globalStatus.__mcrRenderStatus ??= { degradedUntil: 0 }

export function markRenderProviderUnavailable(now = Date.now()) {
  state.degradedUntil = now + DEGRADED_MS
}

export function markRenderSuccessful() {
  state.degradedUntil = 0
}

export function noteRenderResult(providerProduced: boolean) {
  if (providerProduced) markRenderSuccessful()
}

export function getRenderStatus(now = Date.now()): { status: RenderStatus; message: string } {
  if (state.degradedUntil > now) return { status: "degraded", message: RENDER_DEGRADED_MESSAGE }
  if (state.degradedUntil) state.degradedUntil = 0
  return { status: "ok", message: "" }
}
