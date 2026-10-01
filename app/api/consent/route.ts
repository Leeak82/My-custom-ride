import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { CONSENT_COOKIE, readConsent, rememberConsent } from "@/lib/analytics"
import { cookieBase } from "@/lib/config"
import { withDevice } from "@/lib/respond"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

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
  const type = request.headers.get("content-type") || ""
  const json = type.includes("application/json")
  let raw: string | null = null
  if (json) {
    const body = (await request.json().catch(() => null)) as { choice?: string } | null
    raw = body?.choice ?? null
  } else {
    const form = await request.formData().catch(() => null)
    const value = form?.get("choice")
    raw = typeof value === "string" ? value : null
  }
  const choice = raw === "granted" || raw === "denied" ? raw : null
  if (!choice) {
    return withDevice(
      NextResponse.json({ error: { code: "bad_consent", message: "Choose allow or decline." } }, { status: 400 }),
      actor.deviceId,
      actor.needsDeviceCookie,
    )
  }
  await rememberConsent({ deviceId: actor.deviceId, userId: actor.user?.id ?? null, choice })
  const response = json
    ? NextResponse.json({ choice })
    : NextResponse.redirect(new URL(request.headers.get("referer") || "/", request.url), 303)
  response.cookies.set(CONSENT_COOKIE, choice, consentCookieOptions())
  return withDevice(response, actor.deviceId, actor.needsDeviceCookie)
}

export function consentCookieOptions() {
  return { ...cookieBase(), httpOnly: false as const, maxAge: 60 * 60 * 24 * 365 }
}
