import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { isInsightsAdmin } from "@/lib/analytics"
import { prisma } from "@/lib/db"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getActor()
  if (!isInsightsAdmin(actor.user?.email)) {
    return NextResponse.json({ error: { code: "forbidden", message: "Admin only." } }, { status: 403 })
  }
  const { id } = await context.params
  const row = await prisma.rateMyRideSubmission.update({
    where: { id },
    data: { status: "posted", postedAt: new Date() },
  }).catch(() => null)
  if (!row) return NextResponse.json({ error: { code: "missing", message: "That post is not in the queue." } }, { status: 404 })
  return NextResponse.json({ id: row.id, status: row.status })
}
