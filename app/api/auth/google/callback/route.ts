import { NextResponse } from "next/server"
import { appUrl, cookieBase } from "@/lib/config"
import { equalsFold } from "@/lib/database-url"
import { prisma } from "@/lib/db"
import { syncConsentToUser, trackRequest } from "@/lib/analytics"
import { attributeSignup, readDeviceCookie } from "@/lib/referrals"
import { safeNextPath } from "@/lib/return-path"
import { attachGuestRender } from "@/lib/guest-render"
import { signUser } from "@/lib/session"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const url = new URL(request.url)
  const code = url.searchParams.get("code")
  const state = url.searchParams.get("state")
  const cookie = request.headers.get("cookie") || ""
  const saved = cookie.match(/sf_oauth_state=([^;]+)/)?.[1]
  if (!code || !state || !saved || saved !== state) {
    return NextResponse.redirect(`${appUrl()}/login?error=google`)
  }
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID || "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
      redirect_uri: `${appUrl()}/api/auth/google/callback`,
      grant_type: "authorization_code",
    }),
  })
  const token = (await tokenRes.json()) as { access_token?: string }
  if (!token.access_token) return NextResponse.redirect(`${appUrl()}/login?error=google`)
  const profileRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${token.access_token}` },
  })
  const profile = (await profileRes.json()) as { email?: string; name?: string; id?: string }
  if (!profile.email || !profile.id) return NextResponse.redirect(`${appUrl()}/login?error=google`)
  const email = profile.email.trim().toLowerCase()
  const existing = await prisma.user.findFirst({
    where: { OR: [{ googleSub: profile.id }, { email: equalsFold(email) }] },
  })
  const user = existing
    ? await prisma.user.update({
        where: { id: existing.id },
        data: { googleSub: profile.id, name: profile.name, email: existing.email },
      })
    : await prisma.user.create({
        data: { email, name: profile.name, googleSub: profile.id },
      })
  const deviceId = readDeviceCookie(request.headers.get("cookie"))
  await attributeSignup({
    userId: user.id,
    email: user.email,
    created: !existing,
    cookieHeader: request.headers.get("cookie"),
  })
  await syncConsentToUser(request.headers.get("cookie"), user.id, deviceId)
  if (!existing && deviceId) await trackRequest(request, "sign_up", { method: "google" }, deviceId)
  await attachGuestRender(user.id, request.headers.get("cookie"))
  const jwt = await signUser({ uid: user.id, email: user.email })
  const nextCookie = cookie.match(/(?:^|; )sf_auth_next=([^;]*)/)?.[1] || ""
  let decodedNext = ""
  try {
    decodedNext = nextCookie ? decodeURIComponent(nextCookie) : ""
  } catch {
    decodedNext = ""
  }
  const next = safeNextPath(decodedNext)
  const response = NextResponse.redirect(`${appUrl()}${next}`)
  response.cookies.set("sf_user", jwt, { ...cookieBase(), maxAge: 60 * 60 * 24 * 30 })
  response.cookies.set("sf_oauth_state", "", { ...cookieBase(), maxAge: 0 })
  response.cookies.set("sf_auth_next", "", { ...cookieBase(), maxAge: 0 })
  return response
}
