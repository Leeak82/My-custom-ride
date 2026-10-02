import { NextResponse } from "next/server"
import { appUrl } from "@/lib/config"
import { sendResend } from "@/lib/mail"
import { prisma } from "@/lib/db"
import { getActor } from "@/lib/actor"
import { newMagicToken } from "@/lib/session"
import { fail, withDevice } from "@/lib/respond"
import { authMethodsFromEnv, EMAIL_SIGNIN_LATER } from "@/lib/auth-methods"
import { safeNextPath } from "@/lib/return-path"
import { JobError } from "@/lib/render-job"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function POST(request: Request) {
  const actor = await getActor()
  try {
    const body = (await request.json()) as { email?: string; next?: string }
    const email = (body.email ?? "").trim().toLowerCase()
    if (!EMAIL.test(email)) throw new JobError(400, "bad_email", "Enter a real email address.")
    if (!(await authMethodsFromEnv()).email) throw new JobError(503, "email_unavailable", EMAIL_SIGNIN_LATER)
    const next = safeNextPath(body.next)
    const { token, tokenHash } = newMagicToken()
    await prisma.magicLink.create({
      data: {
        email,
        tokenHash,
        expiresAt: new Date(Date.now() + 20 * 60 * 1000),
      },
    })
    const link = `${appUrl()}/api/auth/verify?token=${token}&next=${encodeURIComponent(next)}`
    const delivered = await deliver(email, link)
    console.log(JSON.stringify({ event: "magic_link", email, delivery: delivered }))
    return withDevice(
      NextResponse.json({
        ok: true,
        delivery: delivered,
        devLink: delivered === "dev" ? link : undefined,
      }),
      actor.deviceId,
      actor.needsDeviceCookie,
    )
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}

async function deliver(email: string, link: string) {
  const sent = await sendResend({
    to: email,
    subject: "Your My Custom Ride sign-in link",
    text: `Sign in to My Custom Ride:\n${link}\n\nThis link expires in 20 minutes.`,
  })
  if (sent === "skipped") {
    if (process.env.NODE_ENV === "production") {
      throw new JobError(503, "email_unavailable", EMAIL_SIGNIN_LATER)
    }
    return "dev" as const
  }
  if (sent === "failed") throw new JobError(502, "email_failed", "Could not send the sign-in email.")
  return "email" as const
}
