import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { chooseProvider } from "@/lib/ai/providers"
import { creditSnapshot } from "@/lib/billing"
import { stripeReady } from "@/lib/stripe"
import { withDevice } from "@/lib/respond"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

export async function GET() {
  const actor = await getActor()
  const credits = await creditSnapshot(actor.deviceId, actor.user?.id ?? null)
  const provider = chooseProvider()
  return withDevice(
    NextResponse.json({
      user: actor.user ? { email: actor.user.email, name: actor.user.name } : null,
      credits,
      provider: { id: provider.id, model: provider.model, demo: provider.demo, reason: provider.reason },
      stripe: stripeReady(),
      google: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    }),
    actor.deviceId,
    actor.needsDeviceCookie,
  )
}
