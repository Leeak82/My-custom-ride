import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { listBuilds } from "@/lib/garage"
import { fail, withDevice } from "@/lib/respond"
import { JobError } from "@/lib/render-job"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in to see your builds.")
    const builds = await listBuilds(actor.user.id)
    return withDevice(NextResponse.json({ builds }), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
