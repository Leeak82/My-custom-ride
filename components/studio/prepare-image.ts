import { MAX_UPLOAD_BYTES, validateUploadMeta } from "@/lib/uploads"
import { readJpegOrientation } from "@/lib/exif"

const MAX_EDGE = 2560

export async function prepareUpload(file: File) {
  const mime = file.type || mimeFromName(file.name)
  const meta = validateUploadMeta({ size: file.size, mime })
  if (!meta.ok) throw new Error(meta.message)
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions)
    const blob = await canvasJpeg(bitmap, 1)
    bitmap.close?.()
    return new File([blob], "photo.jpg", { type: "image/jpeg" })
  } catch {
    if (!mime.includes("jpeg") && !mime.includes("jpg")) {
      if (file.size <= MAX_UPLOAD_BYTES) return file
      throw new Error("This browser could not read that photo. Export a JPEG and try again.")
    }
  }
  const bytes = new Uint8Array(await file.arrayBuffer())
  const orientation = readJpegOrientation(bytes)
  const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/jpeg" }))
  const blob = await canvasJpeg(bitmap, orientation)
  bitmap.close?.()
  return new File([blob], "photo.jpg", { type: "image/jpeg" })
}

async function canvasJpeg(bitmap: ImageBitmap, orientation: number) {
  const swap = orientation >= 5 && orientation <= 8
  const srcW = bitmap.width
  const srcH = bitmap.height
  const long = Math.max(swap ? srcH : srcW, swap ? srcW : srcH)
  const scale = long > MAX_EDGE ? MAX_EDGE / long : 1
  const width = Math.round((swap ? srcH : srcW) * scale)
  const height = Math.round((swap ? srcW : srcH) * scale)
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Could not prepare the photo.")
  ctx.save()
  applyOrientation(ctx, orientation, width, height)
  const dw = swap ? height : width
  const dh = swap ? width : height
  ctx.drawImage(bitmap, 0, 0, dw, dh)
  ctx.restore()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.86))
  if (!blob) throw new Error("Could not prepare the photo.")
  return blob
}

function applyOrientation(ctx: CanvasRenderingContext2D, orientation: number, width: number, height: number) {
  switch (orientation) {
    case 2:
      ctx.transform(-1, 0, 0, 1, width, 0)
      break
    case 3:
      ctx.transform(-1, 0, 0, -1, width, height)
      break
    case 4:
      ctx.transform(1, 0, 0, -1, 0, height)
      break
    case 5:
      ctx.transform(0, 1, 1, 0, 0, 0)
      break
    case 6:
      ctx.transform(0, 1, -1, 0, height, 0)
      break
    case 7:
      ctx.transform(0, -1, -1, 0, height, width)
      break
    case 8:
      ctx.transform(0, -1, 1, 0, 0, width)
      break
    default:
      break
  }
}

function mimeFromName(name: string) {
  const lower = name.toLowerCase()
  if (lower.endsWith(".png")) return "image/png"
  if (lower.endsWith(".webp")) return "image/webp"
  if (lower.endsWith(".heic")) return "image/heic"
  if (lower.endsWith(".heif")) return "image/heif"
  return "image/jpeg"
}
