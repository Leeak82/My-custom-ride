import { timingSafeEqual } from "crypto"
import { NextResponse } from "next/server"
import { deleteUserAccount } from "@/lib/account-delete"
import { ensureReady } from "@/lib/bootstrap"
import { cookieBase } from "@/lib/config"
import { prisma } from "@/lib/db"
import { signUser } from "@/lib/session"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const EMAIL = /^bayline-flyer\+\d+@example\.com$/

function authorized(request: Request) {
  const expected = process.env.MCR_CHECK_TOKEN ?? ""
  const got = request.headers.get("x-mcr-check") ?? ""
  if (expected.length < 24 || got.length !== expected.length) return false
  return timingSafeEqual(Buffer.from(expected), Buffer.from(got))
}

export async function POST(request: Request) {
  if (!authorized(request)) return new NextResponse(null, { status: 404 })
  await ensureReady()
  const email = `bayline-flyer+${Date.now()}@example.com`
  const user = await prisma.user.create({ data: { email, name: "Bayline Wheels" } })
  const jwt = await signUser({ uid: user.id, email: user.email })
  const response = NextResponse.json({ ok: true })
  response.cookies.set("sf_user", jwt, { ...cookieBase(), maxAge: 60 * 30 })
  return response
}

export async function DELETE(request: Request) {
  if (!authorized(request)) return new NextResponse(null, { status: 404 })
  await ensureReady()
  const users = await prisma.user.findMany({ where: { email: { startsWith: "bayline-flyer+" } } })
  let deleted = 0
  for (const user of users) {
    if (!EMAIL.test(user.email)) continue
    await deleteUserAccount(user.id)
    deleted += 1
  }
  return NextResponse.json({ deleted })
}
