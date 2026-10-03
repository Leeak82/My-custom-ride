import { NextResponse } from "next/server"
import sharp from "sharp"
import { prisma } from "@/lib/db"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** Public studio bases only; never user uploads or saved renders. Reading cannot generate images. */
export async function GET(request: Request) {
  const key = new URL(request.url).searchParams.get("key")
  if (key === null) {
    const rows = await prisma.vehicleBase.findMany({
      where: { status: "ready", demo: false, bytes: { not: null } },
      select: { cacheKey: true },
      orderBy: { updatedAt: "desc" },
      take: 200,
    })
    return NextResponse.json({ thumbnails: rows.map((row) => ({
      key: row.cacheKey,
      url: `/api/vehicle-base/thumbnail?key=${encodeURIComponent(row.cacheKey)}`,
    })) })
  }
  if (!key || key.length > 240) return new NextResponse(null, { status: 400 })
  const row = await prisma.vehicleBase.findUnique({
    where: { cacheKey: key },
    select: { bytes: true, status: true, demo: true },
  })
  if (row?.status !== "ready" || row.demo || !row.bytes?.length) {
    return new NextResponse(null, { status: 404 })
  }
  const bytes = await sharp(Buffer.from(row.bytes)).resize({ width: 400, withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer()
  return new NextResponse(new Uint8Array(bytes), { headers: {
    "Content-Type": "image/jpeg",
    "Cache-Control": "public, max-age=3600",
    "X-Content-Type-Options": "nosniff",
  } })
}
