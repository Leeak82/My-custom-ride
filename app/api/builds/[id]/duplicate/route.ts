import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { duplicateBuild } from "@/lib/garage"
import { fail, withDevice } from "@/lib/respond"
import { JobError } from "@/lib/render-job"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in to copy this build.")
    const { id } = await context.params
    const build = await duplicateBuild(actor.user.id, actor.deviceId, id)
    return withDevice(NextResponse.json({ build }), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
