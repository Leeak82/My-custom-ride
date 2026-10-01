import { NextResponse } from "next/server"
import { deleteUserAccount } from "@/lib/account-delete"
import { getActor } from "@/lib/actor"
import { cookieBase } from "@/lib/config"
import { fail, withDevice } from "@/lib/respond"
import { JobError } from "@/lib/render-job"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function DELETE() {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in first.")
    await deleteUserAccount(actor.user.id)
    const response = NextResponse.json({ ok: true })
    response.cookies.set("sf_user", "", { ...cookieBase(), maxAge: 0 })
    return withDevice(response, actor.deviceId, actor.needsDeviceCookie)
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
