import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { trackRequest } from "@/lib/analytics"
import { isAnalyticsEvent } from "@/lib/analytics-events"
import { hitRateLimit } from "@/lib/rate-limit"
import { withDevice } from "@/lib/respond"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  const actor = await getActor()
  if (await hitRateLimit(`analytics:${actor.deviceId}`, 60, 60)) {
    return withDevice(
      NextResponse.json({ recorded: false }, { status: 429 }),
      actor.deviceId,
      actor.needsDeviceCookie,
    )
  }
  const body = (await request.json().catch(() => null)) as { name?: string; props?: Record<string, unknown> } | null
  const name = body?.name || ""
  if (!isAnalyticsEvent(name)) {
    return withDevice(
      NextResponse.json({ recorded: false }, { status: 400 }),
      actor.deviceId,
      actor.needsDeviceCookie,
    )
  }
  const result = await trackRequest(request, name, body?.props ?? {}, actor.deviceId)
  return withDevice(NextResponse.json(result), actor.deviceId, actor.needsDeviceCookie)
}
