import { NextResponse } from "next/server"
import type Stripe from "stripe"
import { activateSubscription, grantTopup, markSubscriptionStatus, planFromMetadata, resetPeriod, syncSubscription } from "@/lib/billing"
import { getStripe, periodBounds } from "@/lib/stripe"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  const stripe = getStripe()
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  if (!stripe || !secret) {
    return NextResponse.json(
      { error: { code: "stripe_off", message: "Stripe webhook is not configured." } },
      { status: 503 },
    )
  }
  const signature = request.headers.get("stripe-signature")
  if (!signature) {
    return NextResponse.json({ error: { code: "bad_signature", message: "Missing signature." } }, { status: 400 })
  }
  const body = await request.text()
  let event: Stripe.Event
  try {
    event = stripe.webhooks.constructEvent(body, signature, secret)
  } catch (error) {
    return NextResponse.json(
      { error: { code: "bad_signature", message: error instanceof Error ? error.message : "Bad signature" } },
      { status: 400 },
    )
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object
    const userId = session.metadata?.userId
    if (userId && (session.metadata?.kind === "topup" || session.metadata?.packId === "topup_25")) {
      if (session.payment_status === "paid") {
        const result = await grantTopup({
          userId,
          stripeEventId: `checkout:${session.id}`,
          amountCents: session.amount_total,
        })
        console.log(JSON.stringify({ event: "stripe_topup", stripeEvent: event.id, ...result }))
      }
    } else if (userId && session.mode === "subscription" && session.metadata?.kind !== "shop" && session.metadata?.planId !== "shop") {
      const plan = planFromMetadata(session.metadata)
      if (plan) {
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
          userId,
          planId: plan.planId,
          interval: plan.interval,
          stripeCustomerId: customerId,
          stripeSubscriptionId: subscriptionId,
          periodStart,
          periodEnd,
          status: "active",
        })
        console.log(JSON.stringify({ event: "stripe_subscription", stripeEvent: event.id, ...result }))
      }
    }
  }

  if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
    const subscription = event.data.object
    const plan = planFromMetadata(subscription.metadata)
    const userId = subscription.metadata?.userId
    const customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id
    const bounds = periodBounds(subscription)
    const ended = event.type === "customer.subscription.deleted" || subscription.status === "canceled"
    if (plan && userId && subscription.metadata?.kind !== "shop" && subscription.metadata?.planId !== "shop") {
      await syncSubscription({
        userId,
        planId: plan.planId,
        interval: plan.interval,
        stripeCustomerId: customerId,
        stripeSubscriptionId: subscription.id,
        periodStart: bounds.start,
        periodEnd: bounds.end,
        status: ended ? "canceled" : subscription.status,
        cancelAtPeriodEnd: ended || subscription.cancel_at_period_end,
      })
    } else {
      await markSubscriptionStatus({
        stripeSubscriptionId: subscription.id,
        status: ended ? "canceled" : subscription.status,
        cancelAtPeriodEnd: ended || subscription.cancel_at_period_end,
      })
    }
  }

  if (event.type === "invoice.paid") {
    const invoice = event.data.object
    const subscriptionId = invoiceSubscriptionId(invoice)
    const line = invoice.lines?.data?.[0]
    if (subscriptionId && line?.period?.start && line.period.end) {
      const result = await resetPeriod({
        stripeEventId: event.id,
        stripeSubscriptionId: subscriptionId,
        periodStart: new Date(line.period.start * 1000),
        periodEnd: new Date(line.period.end * 1000),
      })
      console.log(JSON.stringify({ event: "stripe_invoice", stripeEvent: event.id, ...result }))
    }
  }

  return NextResponse.json({ received: true })
}

function invoiceSubscriptionId(invoice: Stripe.Invoice) {
  const record = invoice as Stripe.Invoice & {
    subscription?: string | { id: string } | null
    parent?: { subscription_details?: { subscription?: string | { id: string } | null } | null } | null
  }
  const direct = record.subscription
  if (typeof direct === "string") return direct
  if (direct && typeof direct === "object" && "id" in direct) return direct.id
  const nested = record.parent?.subscription_details?.subscription
  if (typeof nested === "string") return nested
  if (nested && typeof nested === "object" && "id" in nested) return nested.id
  return null
}
