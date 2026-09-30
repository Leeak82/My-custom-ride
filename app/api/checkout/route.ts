import { NextResponse } from "next/server"
import { appUrl, getPack } from "@/lib/config"
import { getActor } from "@/lib/actor"
import { getStripe } from "@/lib/stripe"
import { fail, withDevice } from "@/lib/respond"
import { JobError } from "@/lib/render-job"

export const runtime = "nodejs"

export async function POST(request: Request) {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in before buying a pack.")
    const body = (await request.json()) as { packId?: string }
    const pack = getPack(body.packId || "")
    if (!pack) throw new JobError(400, "bad_pack", "Choose a pack.")
    const stripe = getStripe()
    if (!stripe) {
      return withDevice(
        NextResponse.json({ demo: true, packId: pack.id }),
        actor.deviceId,
        actor.needsDeviceCookie,
      )
    }
    const bucket = Math.floor(Date.now() / (5 * 60 * 1000))
    const session = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        client_reference_id: actor.user.id,
        customer_email: actor.user.email,
        success_url: `${appUrl()}/account?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${appUrl()}/pricing?checkout=cancel`,
        metadata: { userId: actor.user.id, packId: pack.id },
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "usd",
              unit_amount: pack.amountCents,
              product_data: {
                name: `Stillframe ${pack.name}`,
                description: "Credits do not expire. One credit renders one edit.",
              },
            },
          },
        ],
      },
      { idempotencyKey: `pack:${actor.user.id}:${pack.id}:${bucket}` },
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
