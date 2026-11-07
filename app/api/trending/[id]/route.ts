import { NextResponse } from "next/server"
import { trendingImage } from "@/lib/trending"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  const bytes = await trendingImage(id)
  if (!bytes) return NextResponse.json({ error: { code: "missing", message: "That build is not shared." } }, { status: 404 })
  return new NextResponse(new Uint8Array(bytes), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=3600" },
  })
}
