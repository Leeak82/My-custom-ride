import fs from "fs"
import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { prisma } from "@/lib/db"
import { saveVehiclePhoto } from "@/lib/garage"
import { normalizePhoto } from "@/lib/images"
import { fail, withDevice } from "@/lib/respond"
import { JobError } from "@/lib/render-job"
import { validateUploadMeta } from "@/lib/uploads"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getActor()
  const { id } = await context.params
  if (!actor.user) return NextResponse.json({ error: { code: "auth_required", message: "Sign in first." } }, { status: 401 })
  const row = await prisma.vehicle.findFirst({
    where: { id, userId: actor.user.id },
    select: { photoPath: true, photoBytes: true },
  })
  const file = row?.photoBytes?.byteLength
    ? Buffer.from(row.photoBytes)
    : row?.photoPath && fs.existsSync(row.photoPath)
      ? fs.readFileSync(row.photoPath)
      : null
  if (!file) {
    return NextResponse.json({ error: { code: "missing", message: "That vehicle has no photo." } }, { status: 404 })
  }
  return new NextResponse(new Uint8Array(file), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600" },
  })
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in to add a photo.")
    const { id } = await context.params
    const form = await request.formData()
    const file = form.get("file")
    if (!(file instanceof File)) throw new JobError(400, "bad_upload", "Choose a photo.")
    const bytes = Buffer.from(await file.arrayBuffer())
    const meta = validateUploadMeta({ size: bytes.length, mime: file.type || "image/jpeg" })
    if (!meta.ok) throw new JobError(400, "bad_upload", meta.message)
    const photo = await normalizePhoto(bytes)
    const vehicle = await saveVehiclePhoto(actor.user.id, id, photo.jpeg)
    return withDevice(NextResponse.json({ vehicle }), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
