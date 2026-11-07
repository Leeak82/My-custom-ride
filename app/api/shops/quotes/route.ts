import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { fail, withDevice } from "@/lib/respond"
import { JobError } from "@/lib/render-job"
import { listQuotesForShop, respondToQuote } from "@/lib/shop-quotes"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in to see quote requests.")
    const quotes = await listQuotesForShop(actor.user.id)
    return withDevice(NextResponse.json({ quotes }), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}

export async function POST(request: Request) {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in to answer a quote request.")
    const body = (await request.json()) as { leadId?: string; price?: unknown; notes?: unknown; eta?: unknown }
    if (!body.leadId) throw new JobError(400, "bad_quote", "Choose a quote request.")
    const quote = await respondToQuote({ userId: actor.user.id, leadId: body.leadId, price: body.price, notes: body.notes, eta: body.eta })
    return withDevice(
      NextResponse.json({ quote: { leadId: quote.leadId, priceCents: quote.priceCents, notes: quote.notes, eta: quote.eta } }),
      actor.deviceId,
      actor.needsDeviceCookie,
    )
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
