import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { prisma } from "@/lib/db"
import { hitRateLimit } from "@/lib/rate-limit"
import { withDevice } from "@/lib/respond"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

async function counts(token: string) {
  const rows = await prisma.analyticsEvent.findMany({
    where: { name: "build_vote", subject: { endsWith: `:vote:${token}` } },
    select: { propsJson: true },
  })
  let fire = 0
  let trash = 0
  for (const row of rows) {
    if (row.propsJson === '{"vote":"fire"}') fire += 1
    if (row.propsJson === '{"vote":"trash"}') trash += 1
  }
  return { fire, trash }
}

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params
  const exists = await prisma.render.findUnique({ where: { shareToken: token }, select: { id: true } })
  if (!exists) return NextResponse.json({ error: { message: "Shared build not found." } }, { status: 404 })
  return NextResponse.json({ counts: await counts(token) })
}

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  const actor = await getActor()
  const { token } = await context.params
  if (await hitRateLimit(`build-vote:${actor.deviceId}`, 30, 60)) {
    return withDevice(NextResponse.json({ error: { message: "Too many votes. Try again shortly." } }, { status: 429 }), actor.deviceId, actor.needsDeviceCookie)
  }
  const exists = await prisma.render.findUnique({ where: { shareToken: token }, select: { id: true } })
  if (!exists) return withDevice(NextResponse.json({ error: { message: "Shared build not found." } }, { status: 404 }), actor.deviceId, actor.needsDeviceCookie)
  const body = (await request.json().catch(() => null)) as { vote?: unknown } | null
  const vote = body?.vote === "fire" || body?.vote === "trash" ? body.vote : null
  if (!vote) return withDevice(NextResponse.json({ error: { message: "Invalid vote." } }, { status: 400 }), actor.deviceId, actor.needsDeviceCookie)
  const subject = `${actor.deviceId}:vote:${token}`
  await prisma.$transaction([
    prisma.analyticsEvent.deleteMany({ where: { name: "build_vote", subject } }),
    prisma.analyticsEvent.create({ data: { name: "build_vote", subject, propsJson: JSON.stringify({ vote }) } }),
  ])
  return withDevice(NextResponse.json({ vote, counts: await counts(token) }), actor.deviceId, actor.needsDeviceCookie)
}
