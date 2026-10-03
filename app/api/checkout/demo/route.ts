import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { cancelDemoPlan, grantDemoPlan, grantDemoTopup } from "@/lib/billing"
import { fail, withDevice } from "@/lib/respond"
import { JobError } from "@/lib/render-job"
import { demoBillingAllowed } from "@/lib/billing-mode"
import { TOPUP } from "@/lib/plans"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  const actor = await getActor()
  try {
    if (!demoBillingAllowed()) throw new JobError(503, "demo_disabled", "Demo billing is unavailable. Choose a paid plan.")
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in first. Demo billing does not charge a card.")
    const body = (await request.json()) as { planId?: string; interval?: string; packId?: string; cancel?: boolean }
    if (body.cancel) {
      const result = await cancelDemoPlan(actor.user.id)
      return withDevice(NextResponse.json({ ...result, demo: true }), actor.deviceId, actor.needsDeviceCookie)
    }
    if (body.planId === "shop") {
      throw new JobError(
        503,
        "shop_unpriced",
        "Shop mode is its own B2B plan. No consumer plan was granted, and no price is listed here.",
      )
    }
    if (body.packId) {
      if (body.packId !== TOPUP.id) throw new JobError(400, "bad_pack", "That top-up is not sold.")
      const result = await grantDemoTopup({ userId: actor.user.id })
      if (!result.ok) throw new JobError(400, "demo_pack", result.message)
      return withDevice(NextResponse.json({ ...result, demo: true }), actor.deviceId, actor.needsDeviceCookie)
    }
    const interval = body.interval === "year" ? "year" : "month"
    const result = await grantDemoPlan({ userId: actor.user.id, planId: body.planId || "", interval })
    if (!result.ok) throw new JobError(400, "demo_plan", result.message)
    return withDevice(NextResponse.json(result), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}

