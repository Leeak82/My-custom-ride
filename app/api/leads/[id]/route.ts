import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { fail, withDevice } from "@/lib/respond"
import { quoteForCustomer } from "@/lib/shop-quotes"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getActor()
  try {
    const { id } = await context.params
    const quote = await quoteForCustomer({ leadId: id, deviceId: actor.deviceId, userId: actor.user?.id ?? null })
    return withDevice(NextResponse.json({ quote }), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
