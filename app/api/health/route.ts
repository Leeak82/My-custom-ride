import { connection } from "next/server"
import { NextResponse } from "next/server"
import { chooseProvider } from "@/lib/ai/providers"
import { ensureReady } from "@/lib/bootstrap"
import { prisma } from "@/lib/db"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

export async function GET() {
  await connection()
  await ensureReady()
  const shops = await prisma.shop.count()
  const provider = chooseProvider()
  return NextResponse.json({
    ok: true,
    commit: process.env.RENDER_GIT_COMMIT || null,
    shops,
    provider: provider.id,
    model: provider.model,
    demo: provider.demo,
    reason: provider.reason,
  })
}

