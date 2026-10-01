import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { createInventoryItem, publicInventory } from "@/lib/shop-inventory-db"
import { fail, withDevice } from "@/lib/respond"
import { JobError } from "@/lib/render-job"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const url = new URL(request.url)
  const result = await publicInventory({ slug: url.searchParams.get("slug"), zip: url.searchParams.get("zip") })
  return NextResponse.json(result)
}

export async function POST(request: Request) {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in to add a part.")
    const body = (await request.json()) as Parameters<typeof createInventoryItem>[1]
    const item = await createInventoryItem(actor.user.id, body)
    return withDevice(NextResponse.json({ item }), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
