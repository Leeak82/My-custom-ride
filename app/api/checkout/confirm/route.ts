import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { activateSubscription, grantTopup, planFromMetadata } from "@/lib/billing"
import { TOPUP } from "@/lib/plans"
import { getStripe, periodBounds } from "@/lib/stripe"
import { fail, withDevice } from "@/lib/respond"
import { JobError } from "@/lib/render-job"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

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
    if (session.payment_status !== "paid" && session.payment_status !== "no_payment_required") {
      throw new JobError(402, "unpaid", "Stripe has not marked this Checkout session paid yet.")
    }
    if (session.mode === "subscription") {
      if (session.metadata?.kind === "shop" || session.metadata?.planId === "shop") {
        return withDevice(
          NextResponse.json({ ok: true, shop: true }),
          actor.deviceId,
          actor.needsDeviceCookie,
        )
      }
      const plan = planFromMetadata(session.metadata)
      if (!plan) throw new JobError(400, "bad_plan", "Checkout did not name a plan.")
      const subscriptionId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id
      let periodStart: Date | null = null
      let periodEnd: Date | null = null
      if (subscriptionId) {
        const subscription = await stripe.subscriptions.retrieve(subscriptionId)
        const bounds = periodBounds(subscription)
        periodStart = bounds.start
        periodEnd = bounds.end
      }
      const customerId = typeof session.customer === "string" ? session.customer : session.customer?.id
      const result = await activateSubscription({
        stripeEventId: `checkout:${session.id}`,
        userId: actor.user.id,
        planId: plan.planId,
        interval: plan.interval,
        stripeCustomerId: customerId,
        stripeSubscriptionId: subscriptionId,
        periodStart,
        periodEnd,
        status: "active",
      })
      if (!result.ok) throw new JobError(400, "bad_plan", result.message)
      return withDevice(NextResponse.json(result), actor.deviceId, actor.needsDeviceCookie)
    }
    if (session.metadata?.packId && session.metadata.packId !== TOPUP.id) {
      throw new JobError(400, "bad_pack", "That payment is not the top-up.")
    }
    const result = await grantTopup({
      userId: actor.user.id,
      stripeEventId: `checkout:${session.id}`,
      amountCents: session.amount_total,
    })
    if (!result.ok) throw new JobError(400, "bad_pack", result.message || "Top-up did not match.")
    return withDevice(NextResponse.json(result), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
