import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { attachInventoryPhoto, inventoryPhoto } from "@/lib/shop-inventory-db"
import { fail, withDevice } from "@/lib/respond"
import { JobError } from "@/lib/render-job"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  const file = await inventoryPhoto(id)
  if (!file) return NextResponse.json({ error: { code: "missing", message: "That photo is not available." } }, { status: 404 })
  return new NextResponse(new Uint8Array(file), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=3600" },
  })
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in to add a photo.")
    const { id } = await context.params
    const form = await request.formData()
    const file = form.get("file")
    if (!(file instanceof File)) throw new JobError(400, "bad_photo", "Choose a photo.")
    const attested = form.get("attest") === "yes"
    const item = await attachInventoryPhoto(actor.user.id, id, Buffer.from(await file.arrayBuffer()), attested)
    return withDevice(NextResponse.json({ item }), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
