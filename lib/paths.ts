import fs from "fs"
import path from "path"

export function dataDir() {
  const dir = process.env.DATA_DIR || path.join(process.cwd(), "data")
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

export function uploadPath(id: string) {
  const dir = path.join(dataDir(), "uploads")
  fs.mkdirSync(dir, { recursive: true })
  return path.join(dir, `${id}.jpg`)
}

export function vehiclePhotoPath(id: string) {
  const dir = path.join(dataDir(), "vehicles")
  fs.mkdirSync(dir, { recursive: true })
  return path.join(dir, `${id}.jpg`)
}

export function inventoryPhotoPath(id: string) {
  const dir = path.join(dataDir(), "inventory")
  fs.mkdirSync(dir, { recursive: true })
  return path.join(dir, `${id}.jpg`)
}

export function logoPath(id: string) {
  const dir = path.join(dataDir(), "logos")
  fs.mkdirSync(dir, { recursive: true })
  return path.join(dir, `${id}.png`)
}

export function renderPath(id: string, variant: "clean" | "display") {
  const dir = path.join(dataDir(), "renders")
  fs.mkdirSync(dir, { recursive: true })
  return path.join(dir, variant === "clean" ? `${id}.jpg` : `${id}.display.jpg`)
}
