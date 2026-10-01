import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { referralSummary } from "@/lib/referrals"
import { withDevice } from "@/lib/respond"

export const runtime = "nodejs"

export async function GET() {
  const actor = await getActor()
  if (!actor.user) {
    return withDevice(
      NextResponse.json({ error: { code: "auth_required", message: "Sign in to see your invites." } }, { status: 401 }),
      actor.deviceId,
      actor.needsDeviceCookie,
    )
  }
  const summary = await referralSummary(actor.user.id)
  return withDevice(NextResponse.json(summary), actor.deviceId, actor.needsDeviceCookie)
}
