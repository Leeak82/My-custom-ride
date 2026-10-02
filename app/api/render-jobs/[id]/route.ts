import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { readRenderJob } from "@/lib/render-job"
import { fail, withDevice } from "@/lib/respond"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getActor()
  try {
    const { id } = await context.params
    const job = await readRenderJob(id, { deviceId: actor.deviceId, userId: actor.user?.id ?? null })
    return withDevice(NextResponse.json({ job }), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error, actor.deviceId, actor.user?.id), actor.deviceId, actor.needsDeviceCookie)
  }
}
