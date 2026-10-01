import { NextResponse } from "next/server"
import { appUrl } from "@/lib/config"
import { getActor } from "@/lib/actor"
import { getStripe } from "@/lib/stripe"
import { fail, withDevice } from "@/lib/respond"
import { JobError } from "@/lib/render-job"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

export async function POST() {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in first.")
    const stripe = getStripe()
    if (!stripe || !actor.user.stripeCustomerId) {
      return withDevice(
        NextResponse.json({
          demo: true,
          message: stripe
            ? "Subscribe first. The Customer Portal opens after Stripe has a customer."
            : "Stripe is not configured. Demo plans change on this page and are labeled as a demo.",
        }),
        actor.deviceId,
        actor.needsDeviceCookie,
      )
    }
    try {
      const session = await stripe.billingPortal.sessions.create({
        customer: actor.user.stripeCustomerId,
        return_url: `${appUrl()}/dashboard`,
      })
      return withDevice(NextResponse.json({ url: session.url }), actor.deviceId, actor.needsDeviceCookie)
    } catch (error) {
      const message = error instanceof Error ? error.message : "Stripe could not open the Customer Portal."
      throw new JobError(502, "portal_failed", message)
    }
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
