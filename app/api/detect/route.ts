import fs from "fs"
import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { trackRequest } from "@/lib/analytics"
import { prisma } from "@/lib/db"
import { hitRateLimit } from "@/lib/rate-limit"
import { detectRequestSchema } from "@/lib/render-request"
import { fail, withDevice } from "@/lib/respond"
import { JobError } from "@/lib/render-job"
import { detectPhoto, parseCachedDetection } from "@/lib/vision/detect"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"
export const maxDuration = 60

export async function POST(request: Request) {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in to check this photo.")
    if (await hitRateLimit(`detect:${actor.deviceId}`, 30, 10 * 60)) {
      return withDevice(
        NextResponse.json({ error: { code: "rate_limited", message: "Too many photo checks. Try again in a few minutes." } }, { status: 429 }),
        actor.deviceId,
        actor.needsDeviceCookie,
      )
    }
    const parsed = detectRequestSchema.safeParse(await request.json())
    if (!parsed.success) {
      return withDevice(
        NextResponse.json({ error: { code: "bad_request", message: "Upload a photo first." } }, { status: 400 }),
        actor.deviceId,
        actor.needsDeviceCookie,
      )
    }
    const body = parsed.data
    const upload = await prisma.upload.findFirst({ where: { id: body.uploadId, deviceId: actor.deviceId } })
    if (!upload) {
      return withDevice(
        NextResponse.json({ error: { code: "missing_upload", message: "Upload that photo again." } }, { status: 404 }),
        actor.deviceId,
        actor.needsDeviceCookie,
      )
    }
    const cached = parseCachedDetection(upload.detectionJson)
    if (cached) {
      return withDevice(NextResponse.json({ detection: cached, cached: true }), actor.deviceId, actor.needsDeviceCookie)
    }
    const detection = await detectPhoto(fs.readFileSync(upload.path))
    await prisma.upload.update({ where: { id: upload.id }, data: { detectionJson: JSON.stringify(detection) } })
    await trackRequest(request, "photo_classified", { area: detection.kind }, actor.deviceId)
    return withDevice(NextResponse.json({ detection, cached: false }), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error, actor.deviceId, actor.user?.id ?? null), actor.deviceId, actor.needsDeviceCookie)
  }
}
