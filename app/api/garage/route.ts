import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { creditSnapshot } from "@/lib/billing"
import { stripeReady } from "@/lib/stripe"
import { listBuilds, listQuotes, listVehicles } from "@/lib/garage"
import { fail, withDevice } from "@/lib/respond"
import { JobError } from "@/lib/render-job"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in to open My Garage.")
    const [vehicles, builds, quotes, credits] = await Promise.all([
      listVehicles(actor.user.id),
      listBuilds(actor.user.id),
      listQuotes(actor.user.id),
      creditSnapshot(actor.deviceId, actor.user.id),
    ])
    return withDevice(
      NextResponse.json({
        vehicles,
        builds,
        quotes,
        account: { email: actor.user.email, name: actor.user.name, credits, paymentsOpen: stripeReady() },
      }),
      actor.deviceId,
      actor.needsDeviceCookie,
    )
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
