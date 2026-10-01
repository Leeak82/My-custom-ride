import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { createVehicle, listVehicles } from "@/lib/garage"
import { fail, withDevice } from "@/lib/respond"
import { JobError } from "@/lib/render-job"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in to see your vehicles.")
    const vehicles = await listVehicles(actor.user.id)
    return withDevice(NextResponse.json({ vehicles }), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}

export async function POST(request: Request) {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in to add a vehicle.")
    const body = (await request.json()) as { year?: unknown; make?: unknown; model?: unknown; trim?: unknown }
    const vehicle = await createVehicle(actor.user.id, body)
    return withDevice(NextResponse.json({ vehicle }), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
