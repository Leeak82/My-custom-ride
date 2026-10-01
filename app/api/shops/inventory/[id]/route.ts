import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { deleteInventoryItem, updateInventoryItem } from "@/lib/shop-inventory-db"
import { fail, withDevice } from "@/lib/respond"
import { JobError } from "@/lib/render-job"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in to update a part.")
    const { id } = await context.params
    const body = (await request.json()) as Parameters<typeof updateInventoryItem>[2]
    const item = await updateInventoryItem(actor.user.id, id, body)
    return withDevice(NextResponse.json({ item }), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in to remove a part.")
    const { id } = await context.params
    const result = await deleteInventoryItem(actor.user.id, id)
    return withDevice(NextResponse.json(result), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
