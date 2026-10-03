import { NextResponse } from "next/server"
import { appUrl } from "@/lib/config"
import { getActor } from "@/lib/actor"
import { demoBillingAllowed } from "@/lib/billing-mode"
import { getStripe } from "@/lib/stripe"
import { fail, withDevice } from "@/lib/respond"
import { JobError } from "@/lib/render-job"
import { getPlan, planAmount, TOPUP } from "@/lib/plans"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in before checkout.")
    const body = (await request.json()) as { planId?: string; interval?: string; packId?: string }
    const stripe = getStripe()
    if (!stripe && !demoBillingAllowed()) {
      throw new JobError(503, "stripe_off", "Payments are temporarily unavailable. Please try again later.")
    }
    const bucket = Math.floor(Date.now() / (5 * 60 * 1000))
    if (body.packId) {
      if (body.packId !== TOPUP.id) throw new JobError(400, "bad_pack", "That top-up is not sold.")
      if (!stripe) {
        return withDevice(
          NextResponse.json({ demo: true, packId: TOPUP.id }),
          actor.deviceId,
          actor.needsDeviceCookie,
        )
      }
      const session = await stripe.checkout.sessions.create(
        {
          mode: "payment",
          managed_payments: { enabled: false },
          client_reference_id: actor.user.id,
          ...(actor.user.stripeCustomerId
            ? { customer: actor.user.stripeCustomerId }
            : { customer_email: actor.user.email }),
          success_url: `${appUrl()}/dashboard?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${appUrl()}/pricing?checkout=cancel`,
          metadata: { userId: actor.user.id, packId: TOPUP.id, kind: "topup" },
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency: "usd",
                unit_amount: TOPUP.amountCents,
                product_data: { name: `My Custom Ride ${TOPUP.name}`, description: TOPUP.detail },
              },
            },
          ],
        },
        { idempotencyKey: `topup:${actor.user.id}:${bucket}` },
      )
      return withDevice(
        NextResponse.json({ url: session.url, id: session.id }),
        actor.deviceId,
        actor.needsDeviceCookie,
      )
    }

    if (body.planId === "shop") {
      const price = process.env.STRIPE_SHOP_PRICE_ID
      if (!price) {
        throw new JobError(
          503,
          "shop_unpriced",
          "Shop checkout is not open yet. No monthly price is listed.",
        )
      }
      if (!stripe) {
        throw new JobError(503, "stripe_off", "Shop Checkout needs a Stripe test key. No consumer plan was granted.")
      }
      const session = await stripe.checkout.sessions.create(
        {
          mode: "subscription",
          managed_payments: { enabled: false },
          client_reference_id: actor.user.id,
          ...(actor.user.stripeCustomerId
            ? { customer: actor.user.stripeCustomerId }
            : { customer_email: actor.user.email }),
          success_url: `${appUrl()}/dashboard?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${appUrl()}/shops?checkout=cancel`,
          metadata: { userId: actor.user.id, planId: "shop", kind: "shop" },
          line_items: [{ quantity: 1, price }],
        },
        { idempotencyKey: `shop:${actor.user.id}:${bucket}` },
      )
      return withDevice(
        NextResponse.json({ url: session.url, id: session.id }),
        actor.deviceId,
        actor.needsDeviceCookie,
      )
    }

    const plan = getPlan(body.planId)
    if (!plan) throw new JobError(400, "bad_plan", "Choose Driver, Pro, or Business.")
    const interval = body.interval === "year" ? "year" : "month"
    if (!stripe) {
      return withDevice(
        NextResponse.json({ demo: true, planId: plan.id, interval }),
        actor.deviceId,
        actor.needsDeviceCookie,
      )
    }
    const session = await stripe.checkout.sessions.create(
      {
        mode: "subscription",
        managed_payments: { enabled: false },
        client_reference_id: actor.user.id,
        ...(actor.user.stripeCustomerId
          ? { customer: actor.user.stripeCustomerId }
          : { customer_email: actor.user.email }),
        success_url: `${appUrl()}/dashboard?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${appUrl()}/pricing?checkout=cancel`,
        metadata: { userId: actor.user.id, planId: plan.id, interval, kind: "subscription" },
        subscription_data: {
          metadata: { userId: actor.user.id, planId: plan.id, interval, kind: "subscription" },
        },
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "usd",
              unit_amount: planAmount(plan, interval),
              recurring: { interval },
              product_data: { name: `My Custom Ride ${plan.name}`, description: plan.detail },
            },
          },
        ],
      },
      { idempotencyKey: `sub:${actor.user.id}:${plan.id}:${interval}:${bucket}` },
    )
    return withDevice(
      NextResponse.json({ url: session.url, id: session.id }),
      actor.deviceId,
      actor.needsDeviceCookie,
    )
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}

