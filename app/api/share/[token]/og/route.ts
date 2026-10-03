import { NextResponse } from "next/server"
import { rateCardForToken } from "@/lib/rate-my-ride"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params
  const image = await rateCardForToken(token)
  if (!image) return NextResponse.json({ error: { code: "missing", message: "That share is gone." } }, { status: 404 })
  const headers = new Headers({
    "Content-Type": "image/jpeg",
    "Cache-Control": "public, max-age=86400",
  })
  if (new URL(request.url).searchParams.get("download")) {
    headers.set("Content-Disposition", 'attachment; filename="rate-my-ride.jpg"')
  }
  return new NextResponse(new Uint8Array(image), { headers })
}
