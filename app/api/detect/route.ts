import { readMedia } from "@/lib/media"
import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { trackRequest } from "@/lib/analytics"
import { prisma } from "@/lib/db"
import { hitRateLimit } from "@/lib/rate-limit"
import { detectRequestSchema } from "@/lib/render-request"
import { beginGuest, guestToolAccess, withGuest } from "@/lib/guest-render"
import { fail, withDevice } from "@/lib/respond"
import { clientIp } from "@/lib/actor"
import { detectPhoto, parseCachedDetection } from "@/lib/vision/detect"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"
export const maxDuration = 60

export async function POST(request: Request) {
  const actor = await getActor()
  const guest = actor.user ? null : await beginGuest(request)
  const respond = (response: NextResponse) => withGuest(withDevice(response, actor.deviceId, actor.needsDeviceCookie), guest?.token ?? null)
  try {
    if (!actor.user && guest) {
      const access = await guestToolAccess({
        guestId: guest.guestId,
        deviceId: actor.deviceId,
        ip: clientIp(request),
        userAgent: request.headers.get("user-agent") || "",
      })
      if (!access.ok) {
        return respond(NextResponse.json({ error: { code: access.code, message: access.message } }, { status: access.status }))
      }
    }
    if (await hitRateLimit(`detect:${actor.deviceId}`, 30, 10 * 60)) {
      return respond(
        NextResponse.json({ error: { code: "rate_limited", message: "Too many photo checks. Try again in a few minutes." } }, { status: 429 }),
      )
    }
    const parsed = detectRequestSchema.safeParse(await request.json())
    if (!parsed.success) {
      return respond(NextResponse.json({ error: { code: "bad_request", message: "Upload a photo first." } }, { status: 400 }))
    }
    const body = parsed.data
    const upload = await prisma.upload.findFirst({ where: { id: body.uploadId, deviceId: actor.deviceId } })
    if (!upload) {
      return respond(NextResponse.json({ error: { code: "missing_upload", message: "Upload that photo again." } }, { status: 404 }))
    }
    const cached = parseCachedDetection(upload.detectionJson)
    if (cached) {
      return respond(NextResponse.json({ detection: cached, cached: true }))
    }
    const detection = await detectPhoto(await readMedia(upload.path), upload.kind === "interior" ? "interior" : "exterior")
    if (detection.source === "openai") {
      await prisma.upload.update({ where: { id: upload.id }, data: { detectionJson: JSON.stringify(detection) } })
    }
    await trackRequest(request, "photo_classified", { area: detection.kind }, actor.deviceId)
    return respond(NextResponse.json({ detection, cached: false }))
  } catch (error) {
    return respond(await fail(error, actor.deviceId, actor.user?.id ?? null))
  }
}

