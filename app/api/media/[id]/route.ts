import { readMedia, mediaExists } from "@/lib/media"
import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { trackRequest } from "@/lib/analytics"
import { decorateDisplay } from "@/lib/images"
import { prisma } from "@/lib/db"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params
  const token = new URL(request.url).searchParams.get("t")
  const download = new URL(request.url).searchParams.get("download")
  const actor = await getActor().catch(() => null)
  const row = await prisma.render.findUnique({ where: { id } })
  if (!row || !(await mediaExists(row.displayPath))) {
    return NextResponse.json({ error: { code: "missing", message: "Render not found." } }, { status: 404 })
  }
  const owns = actor && (row.deviceId === actor.deviceId || (actor.user && row.userId === actor.user.id))
  const shared = Boolean(token && row.shareToken === token)
  const childShare = !owns && !shared && token
    ? await prisma.render.findFirst({ where: { shareToken: token, parentRenderId: row.id } })
    : null
  if (!owns && !shared && !childShare) {
    return NextResponse.json({ error: { code: "private", message: "This render is private." } }, { status: 404 })
  }
  const sharedView = Boolean(shared || childShare)
  const paidHd =
    Boolean(download) &&
    Boolean(owns) &&
    row.outputTier === "hd" &&
    row.entitlement !== "guest" &&
    row.entitlement !== "intro" &&
    row.entitlement !== "cache" &&
    await mediaExists(row.imagePath)
  const file = sharedView
    ? await decorateDisplay(await readMedia(await mediaExists(row.imagePath) ? row.imagePath : row.displayPath), {
        watermark: true,
        demo: row.demo,
      })
    : await readMedia(paidHd ? row.imagePath : row.displayPath)
  const headers = new Headers({
    "Content-Type": "image/jpeg",
    "Cache-Control": "private, max-age=3600",
  })
  if (download) {
    headers.set("Content-Disposition", `attachment; filename="my-custom-ride-${row.id}.jpg"`)
    if (actor) await trackRequest(request, "before_after_downloaded", { category: row.category, part: row.productId }, actor.deviceId)
  }
  return new NextResponse(new Uint8Array(file), { headers })
}

