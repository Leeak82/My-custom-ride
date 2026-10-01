import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { prisma } from "@/lib/db"
import { toDto } from "@/lib/render-job"
import { withDevice } from "@/lib/respond"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const actor = await getActor()
  const url = new URL(request.url)
  const ids = url.searchParams.get("ids")?.split(",").filter(Boolean).slice(0, 3) ?? []
  const rows = await prisma.render.findMany({
    where: {
      deviceId: actor.deviceId,
      ...(ids.length ? { id: { in: ids } } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: ids.length ? 3 : 12,
  })
  return withDevice(
    NextResponse.json({ renders: rows.map(toDto) }),
    actor.deviceId,
    actor.needsDeviceCookie,
  )
}
