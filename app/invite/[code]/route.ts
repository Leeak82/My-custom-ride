import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { appUrl, cookieBase } from "@/lib/config"
import { openUserInvite, readReferralCookie } from "@/lib/referrals"
import { withDevice } from "@/lib/respond"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

export async function GET(request: Request, context: { params: Promise<{ code: string }> }) {
  const { code } = await context.params
  const actor = await getActor()
  const opened = await openUserInvite(code, actor.deviceId)
  const response = NextResponse.redirect(
    opened ? `${appUrl()}/account` : `${appUrl()}/account?error=ref`,
  )
  if (opened && !opened.self && !readReferralCookie(request.headers.get("cookie"))) {
    response.cookies.set("sf_ref", `u:${opened.code}`, { ...cookieBase(), maxAge: 60 * 60 * 24 * 30 })
  }
  return withDevice(response, actor.deviceId, actor.needsDeviceCookie)
}
