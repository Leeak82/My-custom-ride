import fs from "fs"
import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { trackRequest } from "@/lib/analytics"
import { prisma } from "@/lib/db"
import { fail, withDevice } from "@/lib/respond"
import { detectPhoto } from "@/lib/vision/detect"

export const runtime = "nodejs"
export const maxDuration = 60

export async function POST(request: Request) {
  const actor = await getActor()
  try {
    const body = (await request.json()) as { uploadId?: string }
    if (!body.uploadId) {
      return withDevice(
        NextResponse.json({ error: { code: "bad_request", message: "Upload a photo first." } }, { status: 400 }),
        actor.deviceId,
        actor.needsDeviceCookie,
      )
    }
    const upload = await prisma.upload.findFirst({ where: { id: body.uploadId, deviceId: actor.deviceId } })
    if (!upload) {
      return withDevice(
        NextResponse.json({ error: { code: "missing_upload", message: "Upload that photo again." } }, { status: 404 }),
        actor.deviceId,
        actor.needsDeviceCookie,
      )
    }
    const detection = await detectPhoto(fs.readFileSync(upload.path))
    await trackRequest(request, "photo_classified", { area: detection.kind }, actor.deviceId)
    return withDevice(NextResponse.json({ detection }), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
