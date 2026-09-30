import { NextResponse } from "next/server"
import { getActor, clientIp } from "@/lib/actor"
import { createRender } from "@/lib/render-job"
import { fail, withDevice } from "@/lib/respond"
import type { PhotoKind, RenderOptions } from "@/lib/catalog"

export const runtime = "nodejs"
export const maxDuration = 120

export async function POST(request: Request) {
  const actor = await getActor()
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
    return withDevice(NextResponse.json(result), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error, actor.deviceId, actor.user?.id ?? null), actor.deviceId, actor.needsDeviceCookie)
  }
}
