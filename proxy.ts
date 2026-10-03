import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { prisma } from "@/lib/db"
import { shareMissResponse } from "@/lib/share-missing"

export async function proxy(request: NextRequest) {
  const token = decodeURIComponent(request.nextUrl.pathname.slice("/r/".length))
  if (!token || token.includes("/")) return shareMissResponse()
  try {
    const render = await prisma.render.findUnique({
      where: { shareToken: token },
      select: { id: true },
    })
    if (!render) return shareMissResponse()
  } catch {
    return NextResponse.next()
  }
  return NextResponse.next()
}

export const config = {
  matcher: "/r/:token",
}
