import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { confirmPhoneCode } from "@/lib/referrals"
import { hitRateLimit } from "@/lib/rate-limit"
import { withDevice } from "@/lib/respond"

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
  if (await hitRateLimit(`phone-check:${actor.user.id}`, 10, 600)) {
    return withDevice(
      NextResponse.json({ error: { code: "rate_limited", message: "Too many code attempts. Wait a few minutes." } }, { status: 429 }),
      actor.deviceId,
      actor.needsDeviceCookie,
    )
  }
  const body = (await request.json()) as { phone?: string; code?: string }
  const result = await confirmPhoneCode({
    userId: actor.user.id,
    rawPhone: body.phone ?? "",
    code: body.code ?? "",
    deviceId: actor.deviceId,
  })
  if (!result.ok) {
    return withDevice(
      NextResponse.json({ error: { code: "phone", message: result.message } }, { status: 400 }),
      actor.deviceId,
      actor.needsDeviceCookie,
    )
  }
  return withDevice(
    NextResponse.json({ ok: true, phone: result.phone, reward: result.reward }),
    actor.deviceId,
    actor.needsDeviceCookie,
  )
}
