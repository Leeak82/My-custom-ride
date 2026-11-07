import { NextResponse } from "next/server"
import { getActor, clientIp } from "@/lib/actor"
import { trackRequest } from "@/lib/analytics"
import { getProduct, type RenderOptions } from "@/lib/catalog"
import { beginGuest, withGuest } from "@/lib/guest-render"
import { enqueueRender, JobError } from "@/lib/render-job"
import { renderRequestSchema } from "@/lib/render-request"
import { fail, withDevice } from "@/lib/respond"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"
export const maxDuration = 300

export async function POST(request: Request) {
  const actor = await getActor()
  const guest = actor.user ? null : await beginGuest(request)
  const respond = (response: NextResponse) => withGuest(withDevice(response, actor.deviceId, actor.needsDeviceCookie), guest?.token ?? null)
  let category = "unknown"
  let part = "unknown"
  try {
    const parsed = renderRequestSchema.safeParse(await request.json())
    if (!parsed.success) {
      return respond(
        NextResponse.json(
          { error: { code: "bad_request", message: "Pick a photo and a part." } },
          { status: 400 },
        ),
      )
    }
    const body = parsed.data
    const product = getProduct(body.productId)
    category = product?.category ?? "unknown"
    part = product?.id ?? "unknown"
    await trackRequest(request, "render_started", { category, part }, actor.deviceId)
    const job = await enqueueRender({
      deviceId: actor.deviceId,
      userId: actor.user?.id ?? null,
      guestId: actor.user ? null : guest?.guestId,
      userAgent: request.headers.get("user-agent") || "",
      uploadId: body.uploadId,
      productId: body.productId,
      options: body.options as RenderOptions | undefined,
      parentRenderId: body.stack ? body.parentRenderId : null,
      carLabel: body.carLabel,
      vehicle: body.vehicle,
      shopSlug: body.shopSlug,
      photoKind: body.photoKind,
      quality: body.quality,
      sharePublic: body.sharePublic === true,
      ip: clientIp(request),
      clientRequestId: body.clientRequestId,
    })
    return respond(NextResponse.json({ job }))
  } catch (error) {
    const reason = error instanceof JobError ? error.code : "render_failed"
    await trackRequest(request, "render_failed", { category, part, reason }, actor.deviceId)
    return respond(await fail(error, actor.deviceId, actor.user?.id ?? null))
  }
}
