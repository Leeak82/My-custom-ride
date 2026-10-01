import { getActor } from "@/lib/actor"
import { trackRequest } from "@/lib/analytics"
import { shareRender } from "@/lib/render-job"
import { appUrl } from "@/lib/config"
import { fail, withDevice } from "@/lib/respond"
import { NextResponse } from "next/server"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getActor()
  try {
    const { id } = await context.params
    const render = await shareRender(id, actor.deviceId, actor.user?.id)
    await trackRequest(request, "before_after_shared", { category: render.category, part: render.productId }, actor.deviceId)
    return withDevice(
      NextResponse.json({ render, url: `${appUrl()}/r/${render.shareToken}` }),
      actor.deviceId,
      actor.needsDeviceCookie,
    )
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
