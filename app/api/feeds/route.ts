import { NextResponse } from "next/server"
import { isFeedCategory, loadCategoryOffers } from "@/lib/feeds/load"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const category = new URL(request.url).searchParams.get("category")
  if (!isFeedCategory(category)) return NextResponse.json({ offers: [] })
  const offers = await loadCategoryOffers(category)
  return NextResponse.json({ offers }, { headers: { "Cache-Control": "no-store" } })
}
