export const RENDER_DEADLINE_MS = 120_000
export const RENDER_JOB_KEY = "mcr-render-job"
export const UNFINISHED_RENDER = "That render didn't finish. Try again"

export function renderStageLabel(elapsedMs: number) {
  if (elapsedMs < 3_000) return "Uploading"
  if (elapsedMs < 20_000) return "Building your look"
  if (elapsedMs < 40_000) return "Adding details"
  return "Almost done"
}

/** Moves toward 92% over the usual minute, then holds so a slow render does not look finished. */
export function renderProgressPercent(elapsedMs: number) {
  const ratio = Math.min(1, Math.max(0, elapsedMs / 60_000))
  return Math.round(8 + ratio * 84)
}

export function clockNow() {
  return Date.now()
}

export function formatElapsed(elapsedMs: number) {
  const total = Math.max(0, Math.floor(elapsedMs / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes}:${String(seconds).padStart(2, "0")}`
}

export type StoredRenderJob = {
  requestId: string
  jobId?: string
  startedAt: number
}

export function parseStoredRenderJob(raw: string | null): StoredRenderJob | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<StoredRenderJob>
    if (!value || typeof value.requestId !== "string" || value.requestId.length < 8) return null
    const startedAt = Number(value.startedAt)
    if (!Number.isFinite(startedAt)) return null
    return {
      requestId: value.requestId,
      jobId: typeof value.jobId === "string" ? value.jobId : undefined,
      startedAt,
    }
  } catch {
    return null
  }
}
