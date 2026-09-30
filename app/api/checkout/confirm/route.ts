import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { grantPack } from "@/lib/billing"
import { getStripe } from "@/lib/stripe"
import { fail, withDevice } from "@/lib/respond"
import { JobError } from "@/lib/render-job"

export const runtime = "nodejs"

export async function POST(request: Request) {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in first.")
    const stripe = getStripe()
    if (!stripe) throw new JobError(404, "stripe_off", "Stripe is not configured.")
    const body = (await request.json()) as { sessionId?: string }
    if (!body.sessionId) throw new JobError(400, "bad_request", "Missing Checkout session.")
    const session = await stripe.checkout.sessions.retrieve(body.sessionId)
    if (session.metadata?.userId !== actor.user.id && session.client_reference_id !== actor.user.id) {
      throw new JobError(403, "forbidden", "That payment belongs to another account.")
    }
    if (session.payment_status !== "paid") {
      throw new JobError(402, "unpaid", "Stripe has not marked this payment paid yet.")
    }
    const result = await grantPack({
      userId: actor.user.id,
      packId: session.metadata?.packId || "",
      stripeEventId: `checkout:${session.id}`,
      amountCents: session.amount_total,
    })
    if (!result.ok) throw new JobError(400, "bad_pack", result.message)
    return withDevice(NextResponse.json(result), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
