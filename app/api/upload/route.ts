import { NextResponse } from "next/server"
import { getActor, clientIp } from "@/lib/actor"
import { trackRequest } from "@/lib/analytics"
import { saveUpload } from "@/lib/render-job"
import { fail, withDevice } from "@/lib/respond"
import type { PhotoKind } from "@/lib/catalog"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  const actor = await getActor()
  try {
    const form = await request.formData()
    const file = form.get("file")
    const kind = form.get("kind") === "interior" ? "interior" : "exterior"
    if (!(file instanceof File)) {
      return withDevice(
        NextResponse.json({ error: { code: "bad_upload", message: "Choose a photo first." } }, { status: 400 }),
        actor.deviceId,
        actor.needsDeviceCookie,
      )
    }
    const bytes = Buffer.from(await file.arrayBuffer())
    const upload = await saveUpload({
      deviceId: actor.deviceId,
      userId: actor.user?.id ?? null,
      bytes,
      mime: file.type || "image/jpeg",
      kind: kind as PhotoKind,
      ip: clientIp(request),
    })
    await trackRequest(request, "photo_uploaded", { area: kind }, actor.deviceId)
    return withDevice(
      NextResponse.json({
        upload: {
          id: upload.id,
          width: upload.width,
          height: upload.height,
          kind: upload.kind,
          url: `/api/uploads/${upload.id}`,
          headOn: upload.headOn,
          calipersHidden: upload.calipersHidden,
        },
      }),
      actor.deviceId,
      actor.needsDeviceCookie,
    )
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
