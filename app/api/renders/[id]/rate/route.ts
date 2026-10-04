import { getActor } from "@/lib/actor"
import { createRateMyRide, facebookSharer, RATE_MY_RIDE_CAPTION, requestOrigin } from "@/lib/rate-my-ride"
import { fail, withDevice } from "@/lib/respond"
import { NextResponse } from "next/server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getActor()
  try {
    const { id } = await context.params
    const row = await createRateMyRide({ renderId: id, deviceId: actor.deviceId, userId: actor.user?.id })
    const url = `${requestOrigin(request)}/r/${row.shareToken}`
    return withDevice(
      NextResponse.json({
        url,
        sharer: facebookSharer(url),
        caption: RATE_MY_RIDE_CAPTION,
      }),
      actor.deviceId,
      actor.needsDeviceCookie,
    )
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
