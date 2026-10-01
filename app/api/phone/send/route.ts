import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { issuePhoneCode } from "@/lib/referrals"
import { hitRateLimit } from "@/lib/rate-limit"
import { fail, withDevice } from "@/lib/respond"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  const actor = await getActor()
  if (!actor.user) {
    return withDevice(
      NextResponse.json({ error: { code: "auth_required", message: "Sign in before verifying a phone." } }, { status: 401 }),
      actor.deviceId,
      actor.needsDeviceCookie,
    )
  }
  if (await hitRateLimit(`phone-send:${actor.user.id}`, 5, 600)) {
    return withDevice(
      NextResponse.json({ error: { code: "rate_limited", message: "Wait a few minutes before requesting another code." } }, { status: 429 }),
      actor.deviceId,
      actor.needsDeviceCookie,
    )
  }
  try {
    const body = (await request.json()) as { phone?: string }
    const result = await issuePhoneCode(actor.user.id, body.phone ?? "")
    if (!result.ok) {
      return withDevice(
        NextResponse.json({ error: { code: "phone", message: result.message } }, { status: 400 }),
        actor.deviceId,
        actor.needsDeviceCookie,
      )
    }
    return withDevice(
      NextResponse.json({
        ok: true,
        delivery: result.delivery,
        phone: result.phone,
        devCode: result.delivery === "dev" ? result.devCode : undefined,
      }),
      actor.deviceId,
      actor.needsDeviceCookie,
    )
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
