export const PREVIEW_DB_NAME: string
export const PREVIEW_ISOLATION_FILE: string
export function isolationFilePath(): string
export function previewIsolationActive(): boolean
export function retargetPreviewUrl(url: string, mode: "database" | "schema"): string
export function readPreviewIsolation(): "database" | "schema"
export function applyPreviewDatabaseEnv(): { active: boolean; mode: "database" | "schema" | null }
