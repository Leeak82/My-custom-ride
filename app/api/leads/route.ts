import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { trackRequest } from "@/lib/analytics"
import { directoryLeadRoute, routeLead } from "@/lib/lead-route"
import { leadStatus } from "@/lib/lead-status"
import { validateLead, type LeadInput } from "@/lib/leads"
import { equalsFold } from "@/lib/database-url"
import { prisma } from "@/lib/db"
import { fail, withDevice } from "@/lib/respond"
import { JobError } from "@/lib/render-job"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  const actor = await getActor()
  try {
    const raw = (await request.json()) as LeadInput & { city?: unknown }
    const parsed = validateLead(raw)
    if (!parsed.ok) throw new JobError(400, "bad_lead", parsed.message)
    const render = await prisma.render.findFirst({
      where: { id: parsed.data.renderId, deviceId: actor.deviceId },
    })
    if (!render) throw new JobError(404, "missing_render", "Render a look on this device first.")
    if (parsed.data.shopSlug) {
      const shop = await prisma.shop.findFirst({ where: { slug: equalsFold(parsed.data.shopSlug), active: true } })
      if (!shop) throw new JobError(404, "missing_shop", "That shop is not active.")
    }
    await trackRequest(
      request,
      "shop_quote_requested",
      { category: render.category, city: typeof raw.city === "string" ? raw.city : "" },
      actor.deviceId,
    )
    const mods =
      parsed.data.mods.length
        ? parsed.data.mods
        : [{ productId: render.productId, label: render.label, option: render.optionLabel }]
    // A picked directory shop is not a partner: save it for that shop and never auto-route the owner's contact elsewhere.
    const routed = parsed.data.shopName && !parsed.data.shopSlug ? directoryLeadRoute(parsed.data.shopName) : await routeLead({
      shopSlug: parsed.data.shopSlug || render.shopSlug,
      category: render.category,
      zip: parsed.data.zip,
      name: parsed.data.name,
      email: parsed.data.email,
      phone: parsed.data.phone,
      car: parsed.data.car,
      summary: mods.map((mod) => [mod.label, mod.option].filter(Boolean).join(" ")).join("; "),
    })
    const lead = await prisma.lead.create({
      data: {
        name: parsed.data.name,
        email: parsed.data.email,
        phone: parsed.data.phone,
        zip: parsed.data.zip,
        car: parsed.data.car,
        renderId: render.id,
        shopSlug: routed.shopSlug,
        shopName: routed.shopSlug ? null : routed.shopName || null,
        modsJson: JSON.stringify(mods),
        userId: actor.user?.id,
        status: leadStatus(routed),
      },
    })
    return withDevice(
      NextResponse.json({ lead: { id: lead.id }, notice: routed.notice, delivered: routed.emailed, shopName: routed.shopName || null }),
      actor.deviceId,
      actor.needsDeviceCookie,
    )
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
