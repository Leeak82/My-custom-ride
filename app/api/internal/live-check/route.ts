import { timingSafeEqual } from "crypto"
import { NextResponse } from "next/server"
import { deleteUserAccount } from "@/lib/account-delete"
import { ensureReady } from "@/lib/bootstrap"
import { cookieBase } from "@/lib/config"
import { prisma } from "@/lib/db"
import { signUser } from "@/lib/session"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function authorized(request: Request) {
  const expected = process.env.MCR_CHECK_TOKEN || ""
  const got = request.headers.get("x-mcr-check") || ""
  if (expected.length < 24 || got.length !== expected.length) return false
  return timingSafeEqual(Buffer.from(expected), Buffer.from(got))
}

/** One-off session for a live check. 404 unless MCR_CHECK_TOKEN matches. Remove after the check. */
export async function POST(request: Request) {
  if (!authorized(request)) return new NextResponse(null, { status: 404 })
  await ensureReady()
  const email = `mcr-live-check+${Date.now()}@example.com`
  const user = await prisma.user.create({ data: { email } })
  const jwt = await signUser({ uid: user.id, email: user.email })
  const response = NextResponse.json({ ok: true, email: user.email, userId: user.id })
  response.cookies.set("sf_user", jwt, { ...cookieBase(), maxAge: 60 * 30 })
  return response
}

export async function DELETE(request: Request) {
  if (!authorized(request)) return new NextResponse(null, { status: 404 })
  await ensureReady()
  const users = await prisma.user.findMany({
    where: { email: { startsWith: "mcr-live-check+", endsWith: "@example.com" } },
    select: { id: true },
  })
  for (const user of users) await deleteUserAccount(user.id)
  return NextResponse.json({ deleted: users.length })
}
