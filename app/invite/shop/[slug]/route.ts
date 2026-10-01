import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { appUrl, cookieBase } from "@/lib/config"
import { openShopInvite, readReferralCookie } from "@/lib/referrals"
import { withDevice } from "@/lib/respond"

export const runtime = "nodejs"

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params
  const actor = await getActor()
  const opened = await openShopInvite(slug, actor.deviceId)
  const response = NextResponse.redirect(
    opened ? `${appUrl()}/account` : `${appUrl()}/account?error=ref`,
  )
  if (opened && !readReferralCookie(request.headers.get("cookie"))) {
    response.cookies.set("sf_ref", `s:${opened.slug}`, { ...cookieBase(), maxAge: 60 * 60 * 24 * 30 })
  }
  return withDevice(response, actor.deviceId, actor.needsDeviceCookie)
}
