import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { deleteVehicle, updateVehicle } from "@/lib/garage"
import { fail, withDevice } from "@/lib/respond"
import { JobError } from "@/lib/render-job"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in to edit a vehicle.")
    const { id } = await context.params
    const body = (await request.json()) as { year?: unknown; make?: unknown; model?: unknown; trim?: unknown }
    const vehicle = await updateVehicle(actor.user.id, id, body)
    return withDevice(NextResponse.json({ vehicle }), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in to remove a vehicle.")
    const { id } = await context.params
    await deleteVehicle(actor.user.id, id)
    return withDevice(NextResponse.json({ ok: true }), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
