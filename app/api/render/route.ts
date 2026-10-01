import { NextResponse } from "next/server"
import { getActor, clientIp } from "@/lib/actor"
import { trackRequest } from "@/lib/analytics"
import { getProduct, type RenderOptions } from "@/lib/catalog"
import { createRender, JobError } from "@/lib/render-job"
import { renderRequestSchema } from "@/lib/render-request"
import { fail, withDevice } from "@/lib/respond"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"
export const maxDuration = 300

export async function POST(request: Request) {
  const actor = await getActor()
  if (!actor.user) {
    return withDevice(
      NextResponse.json(
        { error: { code: "auth_required", message: "Sign in to get your 5 free renders." } },
        { status: 401 },
      ),
      actor.deviceId,
      actor.needsDeviceCookie,
    )
  }
  let category = "unknown"
  let part = "unknown"
  try {
    const parsed = renderRequestSchema.safeParse(await request.json())
    if (!parsed.success) {
      return withDevice(
        NextResponse.json(
          { error: { code: "bad_request", message: "Pick a photo and a part." } },
          { status: 400 },
        ),
        actor.deviceId,
        actor.needsDeviceCookie,
      )
    }
    const body = parsed.data
    const product = getProduct(body.productId)
    category = product?.category ?? "unknown"
    part = product?.id ?? "unknown"
    await trackRequest(request, "render_started", { category, part }, actor.deviceId)
    const result = await createRender({
      deviceId: actor.deviceId,
      userId: actor.user.id,
      uploadId: body.uploadId,
      productId: body.productId,
      options: body.options as RenderOptions | undefined,
      parentRenderId: body.stack ? body.parentRenderId : null,
      carLabel: body.carLabel,
      vehicle: body.vehicle,
      shopSlug: body.shopSlug,
      photoKind: body.photoKind,
      ip: clientIp(request),
    })
    await trackRequest(request, "render_completed", { category, part }, actor.deviceId)
    return withDevice(NextResponse.json(result), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    const reason = error instanceof JobError ? error.code : "render_failed"
    await trackRequest(request, "render_failed", { category, part, reason }, actor.deviceId)
    return withDevice(await fail(error, actor.deviceId, actor.user.id), actor.deviceId, actor.needsDeviceCookie)
  }
}
