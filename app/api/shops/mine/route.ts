import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { openShop, shopForUser } from "@/lib/shop-inventory-db"
import { fail, withDevice } from "@/lib/respond"
import { JobError } from "@/lib/render-job"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in to manage shop inventory.")
    const mine = await shopForUser(actor.user.id)
    return withDevice(NextResponse.json(mine ?? { shop: null, items: [] }), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}

export async function POST(request: Request) {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in to open a shop.")
    const body = (await request.json()) as { name?: string; city?: string; zip?: string; notifyEmail?: string }
    const shop = await openShop(actor.user.id, {
      ...body,
      notifyEmail: body.notifyEmail || actor.user.email,
    })
    return withDevice(NextResponse.json({ shop, items: [] }), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
