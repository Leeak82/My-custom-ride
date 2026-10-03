import { NextResponse } from "next/server"
import { prisma } from "@/lib/db"
import { withDevice } from "@/lib/respond"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const NONCE = "HnuKStGlPRwEc1F20nJSzLbmEFxAYord"

/** Preview-only helper so a finished render can be reopened. Remove before review. */
export async function GET(request: Request) {
  if (process.env.IS_PULL_REQUEST !== "true") {
    return NextResponse.json({ error: { code: "missing", message: "Not found." } }, { status: 404 })
  }
  const nonce = new URL(request.url).searchParams.get("nonce")
  if (nonce !== NONCE) {
    return NextResponse.json({ error: { code: "missing", message: "Not found." } }, { status: 404 })
  }
  const row = await prisma.render.findFirst({
    where: { variantOfId: null },
    orderBy: { createdAt: "desc" },
    select: { id: true, deviceId: true, productId: true },
  })
  if (!row) {
    return NextResponse.json({ error: { code: "missing", message: "No finished render." } }, { status: 404 })
  }
  return withDevice(
    NextResponse.json({ renderId: row.id, productId: row.productId }),
    row.deviceId,
    true,
  )
}
