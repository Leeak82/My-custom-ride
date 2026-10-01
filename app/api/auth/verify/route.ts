import { NextResponse } from "next/server"
import { appUrl, cookieBase } from "@/lib/config"
import { prisma } from "@/lib/db"
import { attributeSignup } from "@/lib/referrals"
import { hashToken, signUser } from "@/lib/session"

export const runtime = "nodejs"

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token") || ""
  const row = await prisma.magicLink.findUnique({ where: { tokenHash: hashToken(token) } })
  if (!row || row.usedAt || row.expiresAt.getTime() < Date.now()) {
    return NextResponse.redirect(`${appUrl()}/account?error=link`)
  }
  await prisma.magicLink.update({ where: { id: row.id }, data: { usedAt: new Date() } })
  const existing = await prisma.user.findUnique({ where: { email: row.email } })
  const user = existing ?? (await prisma.user.create({ data: { email: row.email } }))
  await attributeSignup({
    userId: user.id,
    email: user.email,
    created: !existing,
    cookieHeader: request.headers.get("cookie"),
  })
  const jwt = await signUser({ uid: user.id, email: user.email })
  const response = NextResponse.redirect(`${appUrl()}/account`)
  response.cookies.set("sf_user", jwt, { ...cookieBase(), maxAge: 60 * 60 * 24 * 30 })
  return response
}
