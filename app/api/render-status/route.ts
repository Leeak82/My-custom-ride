import { NextResponse } from "next/server"
import { getRenderStatus } from "@/lib/ai/render-status"

export const dynamic = "force-dynamic"

export async function GET() {
  return NextResponse.json(getRenderStatus(), {
    headers: { "Cache-Control": "public, max-age=30, s-maxage=30, stale-while-revalidate=30" },
  })
}
