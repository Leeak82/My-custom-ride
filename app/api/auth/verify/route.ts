import { NextResponse } from "next/server"
import { appUrl, cookieBase } from "@/lib/config"
import { equalsFold } from "@/lib/database-url"
import { prisma } from "@/lib/db"
import { syncConsentToUser, trackRequest } from "@/lib/analytics"
import { attributeSignup, readDeviceCookie } from "@/lib/referrals"
import { safeNextPath } from "@/lib/return-path"
import { attachGuestRender } from "@/lib/guest-render"
import { hashToken, signUser } from "@/lib/session"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const url = new URL(request.url)
  const token = url.searchParams.get("token") || ""
  const next = safeNextPath(url.searchParams.get("next"))
  const row = await prisma.magicLink.findUnique({ where: { tokenHash: hashToken(token) } })
  if (!row || row.usedAt || row.expiresAt.getTime() < Date.now()) {
    return NextResponse.redirect(`${appUrl()}/login?error=link`)
  }
  await prisma.magicLink.update({ where: { id: row.id }, data: { usedAt: new Date() } })
  const existing = await prisma.user.findFirst({ where: { email: equalsFold(row.email) } })
  const user = existing ?? (await prisma.user.create({ data: { email: row.email } }))
  const cookieHeader = request.headers.get("cookie")
  const deviceId = readDeviceCookie(cookieHeader)
  await attributeSignup({
    userId: user.id,
    email: user.email,
    created: !existing,
    cookieHeader,
  })
  await syncConsentToUser(cookieHeader, user.id, deviceId)
  if (!existing && deviceId) await trackRequest(request, "sign_up", { method: "magic" }, deviceId)
  await attachGuestRender(user.id, cookieHeader)
  const jwt = await signUser({ uid: user.id, email: user.email })
  const response = NextResponse.redirect(`${appUrl()}${next}`)
  response.cookies.set("sf_user", jwt, { ...cookieBase(), maxAge: 60 * 60 * 24 * 30 })
  return response
}
