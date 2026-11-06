import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { fail, withDevice } from "@/lib/respond"
import { setBuildShared } from "@/lib/trending"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getActor()
  try {
    const { id } = await context.params
    const body = (await request.json().catch(() => null)) as { share?: unknown } | null
    const saved = await setBuildShared({
      renderId: id,
      deviceId: actor.deviceId,
      userId: actor.user?.id ?? null,
      share: body?.share === true,
    })
    return withDevice(
      NextResponse.json({ id: saved.id, sharePublic: saved.sharePublic === true }),
      actor.deviceId,
      actor.needsDeviceCookie,
    )
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
