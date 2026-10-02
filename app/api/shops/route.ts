import { NextResponse } from "next/server"
import { findShops } from "@/lib/shops"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

export const maxDuration = 60

export async function GET(request: Request) {
  const url = new URL(request.url)
  try {
    const result = await findShops({
      zip: url.searchParams.get("zip"),
      kind: url.searchParams.get("kind"),
    })
    return NextResponse.json(result)
  } catch (error) {
    return NextResponse.json(
      { error: { code: "shops_failed", message: error instanceof Error ? error.message : "Shop search failed." } },
      { status: 502 },
    )
  }
}
