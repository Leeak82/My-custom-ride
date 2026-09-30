import { getActor } from "@/lib/actor"
import { shareRender } from "@/lib/render-job"
import { appUrl } from "@/lib/config"
import { fail, withDevice } from "@/lib/respond"
import { NextResponse } from "next/server"

export const runtime = "nodejs"

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getActor()
  try {
    const { id } = await context.params
    const render = await shareRender(id, actor.deviceId)
    return withDevice(
      NextResponse.json({ render, url: `${appUrl()}/r/${render.shareToken}` }),
      actor.deviceId,
      actor.needsDeviceCookie,
    )
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
