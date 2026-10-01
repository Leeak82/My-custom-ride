import { NextResponse } from "next/server"
import { getActor, clientIp } from "@/lib/actor"
import { trackRequest } from "@/lib/analytics"
import { getProduct, type PhotoKind, type RenderOptions } from "@/lib/catalog"
import { createRender, JobError } from "@/lib/render-job"
import { fail, withDevice } from "@/lib/respond"

export const runtime = "nodejs"
export const maxDuration = 300

export async function POST(request: Request) {
  const actor = await getActor()
  let category = "unknown"
  let part = "unknown"
  try {
    const body = (await request.json()) as {
      uploadId?: string
      productId?: string
      options?: RenderOptions
      parentRenderId?: string | null
      carLabel?: string
      shopSlug?: string | null
      photoKind?: PhotoKind
      stack?: boolean
    }
    const product = body.productId ? getProduct(body.productId) : null
    category = product?.category ?? "unknown"
    part = product?.id ?? "unknown"
    if (!body.uploadId || !body.productId) {
      return withDevice(
        NextResponse.json(
          { error: { code: "bad_request", message: "Pick a photo and a part." } },
          { status: 400 },
        ),
        actor.deviceId,
        actor.needsDeviceCookie,
      )
    }
    await trackRequest(request, "render_started", { category, part }, actor.deviceId)
    const result = await createRender({
      deviceId: actor.deviceId,
      userId: actor.user?.id ?? null,
      uploadId: body.uploadId,
      productId: body.productId,
      options: body.options,
      parentRenderId: body.stack ? body.parentRenderId : null,
      carLabel: body.carLabel,
      shopSlug: body.shopSlug,
      photoKind: body.photoKind,
      ip: clientIp(request),
    })
    await trackRequest(request, "render_completed", { category, part }, actor.deviceId)
    return withDevice(NextResponse.json(result), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    const reason = error instanceof JobError ? error.code : "render_failed"
    await trackRequest(request, "render_failed", { category, part, reason }, actor.deviceId)
    return withDevice(await fail(error, actor.deviceId, actor.user?.id ?? null), actor.deviceId, actor.needsDeviceCookie)
  }
}
