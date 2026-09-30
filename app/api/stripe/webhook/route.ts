import { NextResponse } from "next/server"
import type Stripe from "stripe"
import { grantPack } from "@/lib/billing"
import { getStripe } from "@/lib/stripe"

export const runtime = "nodejs"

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
    if (session.payment_status === "paid" && session.metadata?.userId && session.metadata.packId) {
      const result = await grantPack({
        userId: session.metadata.userId,
        packId: session.metadata.packId,
        stripeEventId: `checkout:${session.id}`,
        amountCents: session.amount_total,
      })
      console.log(JSON.stringify({ event: "stripe_grant", stripeEvent: event.id, ...result }))
    }
  }
  return NextResponse.json({ received: true })
}
