import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { grantDemoPack } from "@/lib/billing"
import { fail, withDevice } from "@/lib/respond"
import { JobError } from "@/lib/render-job"

export const runtime = "nodejs"

export async function POST(request: Request) {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in first. No card required for the demo pack.")
    const body = (await request.json()) as { packId?: string }
    const result = await grantDemoPack({ userId: actor.user.id, packId: body.packId || "" })
    if (!result.ok) throw new JobError(400, "demo_pack", result.message)
    return withDevice(
      NextResponse.json({ ...result, demo: true }),
      actor.deviceId,
      actor.needsDeviceCookie,
    )
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
