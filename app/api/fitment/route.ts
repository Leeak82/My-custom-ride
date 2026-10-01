import { NextResponse } from "next/server"
import { lookupFitment } from "@/lib/fitment"

export const runtime = "nodejs"

export async function GET(request: Request) {
  const url = new URL(request.url)
  const year = Number(url.searchParams.get("year"))
  const spec = await lookupFitment({
    year: Number.isFinite(year) ? year : null,
    make: url.searchParams.get("make"),
    model: url.searchParams.get("model"),
  })
  return NextResponse.json({ spec })
}
