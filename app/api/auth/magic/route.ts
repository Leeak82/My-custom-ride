import { NextResponse } from "next/server"
import { appUrl } from "@/lib/config"
import { prisma } from "@/lib/db"
import { getActor } from "@/lib/actor"
import { newMagicToken } from "@/lib/session"
import { fail, withDevice } from "@/lib/respond"
import { JobError } from "@/lib/render-job"

export const runtime = "nodejs"

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function POST(request: Request) {
  const actor = await getActor()
  try {
    const body = (await request.json()) as { email?: string }
    const email = (body.email ?? "").trim().toLowerCase()
    if (!EMAIL.test(email)) throw new JobError(400, "bad_email", "Enter a real email address.")
    const { token, tokenHash } = newMagicToken()
    await prisma.magicLink.create({
      data: {
        email,
        tokenHash,
        expiresAt: new Date(Date.now() + 20 * 60 * 1000),
      },
    })
    const link = `${appUrl()}/api/auth/verify?token=${token}`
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
  const key = process.env.RESEND_API_KEY
  if (!key) {
    if (process.env.NODE_ENV === "production" && process.env.DEMO_MAGIC_LINKS !== "1") {
      throw new JobError(503, "email_unconfigured", "Email sign-in is not configured yet.")
    }
    return "dev" as const
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || "My Custom Ride <renders@mycustomride.app>",
      to: email,
      subject: "Your My Custom Ride sign-in link",
      text: `Sign in to My Custom Ride:\n${link}\n\nThis link expires in 20 minutes.`,
    }),
  })
  if (!response.ok) throw new JobError(502, "email_failed", "Could not send the sign-in email.")
  return "email" as const
}
