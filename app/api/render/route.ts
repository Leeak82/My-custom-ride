import { NextResponse } from "next/server"
import { getActor, clientIp } from "@/lib/actor"
import { trackRequest } from "@/lib/analytics"
import { getProduct, type RenderOptions } from "@/lib/catalog"
import { beginGuest, withGuest } from "@/lib/guest-render"
import { enqueueRender, JobError, readRenderJob, waitForRenderJob } from "@/lib/render-job"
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
      ip: clientIp(request),
      clientRequestId: body.clientRequestId,
    })

    // Keep the AI edit attached to an active HTTP request. The old implementation
    // returned immediately and left a detached Promise running in the web process;
    // on hosted web instances that work can be interrupted after the response.
    // Existing/idempotent jobs are safe here: waitForRenderJob resolves immediately
    // when this process is not the worker, and the client continues polling them.
    await waitForRenderJob(job.id)
    const latest = await readRenderJob(job.id, { deviceId: actor.deviceId, userId: actor.user?.id ?? null })
    return respond(NextResponse.json({ job: latest }))
  } catch (error) {
    const reason = error instanceof JobError ? error.code : "render_failed"
    await trackRequest(request, "render_failed", { category, part, reason }, actor.deviceId)
    return respond(await fail(error, actor.deviceId, actor.user?.id ?? null))
  }
}
