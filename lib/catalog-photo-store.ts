import fs from "node:fs"
import path from "node:path"
import { prisma } from "@/lib/db"

/** Copy the committed category photographs into Postgres once. The files stay the disk cache. */
export async function seedCatalogPhotos() {
  const dir = path.join(process.cwd(), "public/catalog/categories")
  if (!fs.existsSync(dir)) return 0
  const creditPath = path.join(process.cwd(), "data/catalog-photo-credits.json")
  const credits = fs.existsSync(creditPath) ? JSON.parse(fs.readFileSync(creditPath, "utf8")) as Record<string, unknown> : {}
  const files = fs.readdirSync(dir).filter((name) => name.endsWith(".jpg"))
  let stored = 0
  for (const file of files) {
    const id = file.slice(0, -4)
    const existing = await prisma.catalogPhoto.findUnique({ where: { id }, select: { id: true } })
    if (existing) continue
    const bytes = fs.readFileSync(path.join(dir, file))
    await prisma.catalogPhoto.create({
      data: {
        id,
        bytes: new Uint8Array(bytes),
        credit: JSON.stringify(credits[id] ?? { note: "Photoreal reference generated once for the catalog." }),
        mime: "image/jpeg",
      },
    })
    stored += 1
  }
  return stored
}
