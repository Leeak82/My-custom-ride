import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { importInventoryCsv } from "@/lib/shop-inventory-db"
import { fail, withDevice } from "@/lib/respond"
import { JobError } from "@/lib/render-job"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in to import parts.")
    const form = await request.formData()
    const file = form.get("file")
    if (!(file instanceof File)) throw new JobError(400, "bad_csv", "Choose a CSV file.")
    const text = await file.text()
    const result = await importInventoryCsv(actor.user.id, text)
    return withDevice(NextResponse.json(result), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
