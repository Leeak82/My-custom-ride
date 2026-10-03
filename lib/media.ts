import { prisma } from "@/lib/db"
import { createMediaStorage } from "@/lib/media-storage"

const storage = createMediaStorage({
  async read(key) {
    if (key.kind === "upload") {
      const row = await prisma.upload.findUnique({ where: { id: key.id }, select: { bytes: true } })
      return row?.bytes ?? null
    }
    const row = await prisma.render.findUnique({
      where: { id: key.id },
      select: { imageBytes: true, displayBytes: true },
    })
    return (key.kind === "display" ? row?.displayBytes : row?.imageBytes) ?? null
  },
  async write(key, bytes) {
    const data = new Uint8Array(bytes)
    if (key.kind === "upload") {
      await prisma.upload.update({ where: { id: key.id }, data: { bytes: data } })
    } else {
      await prisma.render.update({
        where: { id: key.id },
        data: key.kind === "display" ? { displayBytes: data } : { imageBytes: data },
      })
    }
  },
  async remove(key) {
    if (key.kind === "upload") {
      await prisma.upload.updateMany({ where: { id: key.id }, data: { bytes: null } })
    } else {
      await prisma.render.updateMany({
        where: { id: key.id },
        data: key.kind === "display" ? { displayBytes: null } : { imageBytes: null },
      })
    }
  },
})

export const readMedia = storage.read
export const writeMedia = storage.write
export const mediaExists = storage.exists
export const removeMedia = storage.remove
export const copyMedia = storage.copy
