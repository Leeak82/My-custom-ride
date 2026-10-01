import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { deleteBuild, getBuild, renameBuild } from "@/lib/garage"
import { fail, withDevice } from "@/lib/respond"
import { JobError } from "@/lib/render-job"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in to open this build.")
    const { id } = await context.params
    const build = await getBuild(actor.user.id, id)
    return withDevice(NextResponse.json({ build }), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in to rename this build.")
    const { id } = await context.params
    const body = (await request.json()) as { title?: unknown }
    const build = await renameBuild(actor.user.id, id, body.title)
    return withDevice(NextResponse.json({ build }), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in to delete this build.")
    const { id } = await context.params
    const result = await deleteBuild(actor.user.id, id)
    return withDevice(NextResponse.json(result), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
