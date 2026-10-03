import { readMedia, mediaExists } from "@/lib/media"
import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { prisma } from "@/lib/db"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params
  const token = new URL(request.url).searchParams.get("t")
  const actor = await getActor()
  const owned = await prisma.upload.findFirst({
    where: {
      id,
      OR: actor.user ? [{ deviceId: actor.deviceId }, { userId: actor.user.id }] : [{ deviceId: actor.deviceId }],
    },
  })
  const shared = !owned && token
    ? await prisma.render.findFirst({ where: { shareToken: token, uploadId: id } })
    : null
  const row = owned || (shared ? await prisma.upload.findUnique({ where: { id } }) : null)
  if (!row || !(await mediaExists(row.path))) {
    return NextResponse.json({ error: { code: "missing", message: "Photo not found." } }, { status: 404 })
  }
  const file = await readMedia(row.path)
  return new NextResponse(new Uint8Array(file), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, max-age=3600",
    },
  })
}

