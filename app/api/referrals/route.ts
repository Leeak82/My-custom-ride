import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { referralSummary } from "@/lib/referrals"
import { withDevice } from "@/lib/respond"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

export async function GET() {
  const actor = await getActor()
  if (!actor.user) {
    return withDevice(
      NextResponse.json({ signedOut: true }),
      actor.deviceId,
      actor.needsDeviceCookie,
    )
  }
  const summary = await referralSummary(actor.user.id)
  return withDevice(NextResponse.json(summary), actor.deviceId, actor.needsDeviceCookie)
}
