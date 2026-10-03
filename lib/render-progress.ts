/** Two sequential edits. Each provider call can run for minutes, so 120s cancelled a live 2-variant render. */
export const RENDER_DEADLINE_MS = 360_000
export const RENDER_JOB_KEY = "mcr-render-job"
export const UNFINISHED_RENDER = "That render didn't finish. Try again"

const STAGE_COPY: Record<string, { label: string; percent: number }> = {
  preparing: { label: "Preparing", percent: 12 },
  uploading: { label: "Preparing", percent: 12 },
  generating: { label: "Generating", percent: 42 },
  checking: { label: "Checking", percent: 62 },
  applying: { label: "Applying", percent: 76 },
  saving: { label: "Saving", percent: 90 },
  retrying: { label: "Reconnecting", percent: 42 },
  done: { label: "Done", percent: 100 },
}

/** Label for a stage the render job wrote. Elapsed time does not choose the label. */
export function renderStageLabel(stage: string) {
  return STAGE_COPY[stage]?.label ?? "Preparing"
}

export function renderStagePercent(stage: string) {
  return STAGE_COPY[stage]?.percent ?? 12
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
