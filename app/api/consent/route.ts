import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { CONSENT_COOKIE, readConsent, rememberConsent } from "@/lib/analytics"
import { cookieBase } from "@/lib/config"
import { withDevice } from "@/lib/respond"

export const runtime = "nodejs"

export async function GET(request: Request) {
  const actor = await getActor()
  return withDevice(
    NextResponse.json({ choice: readConsent(request.headers.get("cookie")) }),
    actor.deviceId,
    actor.needsDeviceCookie,
  )
}

export async function POST(request: Request) {
  const actor = await getActor()
  const body = (await request.json().catch(() => null)) as { choice?: string } | null
  const choice = body?.choice === "granted" || body?.choice === "denied" ? body.choice : null
  if (!choice) {
    return withDevice(
      NextResponse.json({ error: { code: "bad_consent", message: "Choose allow or decline." } }, { status: 400 }),
      actor.deviceId,
      actor.needsDeviceCookie,
    )
  }
  await rememberConsent({ deviceId: actor.deviceId, userId: actor.user?.id ?? null, choice })
  const response = NextResponse.json({ choice })
  response.cookies.set(CONSENT_COOKIE, choice, { ...cookieBase(), maxAge: 60 * 60 * 24 * 365 })
  return withDevice(response, actor.deviceId, actor.needsDeviceCookie)
}
