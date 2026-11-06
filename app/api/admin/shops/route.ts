import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { isInsightsAdmin } from "@/lib/analytics"
import { fail } from "@/lib/respond"
import { listShopSignups, reviewShopSignup } from "@/lib/shop-quotes"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  const actor = await getActor()
  if (!isInsightsAdmin(actor.user?.email)) {
    return NextResponse.json({ error: { code: "forbidden", message: "Admin only." } }, { status: 403 })
  }
  const shops = await listShopSignups()
  return NextResponse.json({ shops })
}

export async function POST(request: Request) {
  const actor = await getActor()
  try {
    const body = (await request.json()) as { slug?: string; decision?: string }
    const decision = body.decision === "approved" || body.decision === "rejected" ? body.decision : null
    if (!body.slug || !decision) {
      return NextResponse.json({ error: { code: "bad_decision", message: "Approve or reject the shop." } }, { status: 400 })
    }
    const shop = await reviewShopSignup({ email: actor.user?.email, slug: body.slug, decision })
    return NextResponse.json({
      shop: { slug: shop.slug, name: shop.name, approvalStatus: shop.approvalStatus, active: shop.active },
    })
  } catch (error) {
    return fail(error)
  }
}
