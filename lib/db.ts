import { PrismaClient } from "@prisma/client"
import { withConnectionLimit } from "@/lib/database-url"
import { applyPreviewDatabaseEnv } from "@/lib/preview-database.mjs"

applyPreviewDatabaseEnv()

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient }
const databaseUrl = withConnectionLimit(process.env.DATABASE_URL || "")

export const prisma = globalForPrisma.prisma ?? new PrismaClient({
  ...(databaseUrl ? { datasources: { db: { url: databaseUrl } } } : {}),
  // Image bytes are fetched explicitly by lib/media, never with Garage metadata.
  omit: {
    upload: { bytes: true },
    render: { imageBytes: true, displayBytes: true },
    logoAsset: { bytes: true },
    vehicle: { photoBytes: true },
    shopInventoryItem: { photoBytes: true },
    catalogPhoto: { bytes: true },
  },
})

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma
