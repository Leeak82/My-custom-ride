export const MAX_UPLOAD_BYTES = 12 * 1024 * 1024

const ALLOWED = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
])

export function validateUploadMeta(input: { size: number; mime: string }) {
  if (!input.size || input.size < 1) {
    return { ok: false as const, message: "That file is empty." }
  }
  if (input.size > MAX_UPLOAD_BYTES) {
    return { ok: false as const, message: "Keep the photo under 12 MB. The studio will shrink it before upload." }
  }
  const mime = input.mime.toLowerCase()
  if (!ALLOWED.has(mime)) {
    return {
      ok: false as const,
      message: "Use a JPEG, PNG, WebP, or HEIC photo from your camera roll.",
    }
  }
  return { ok: true as const }
}
