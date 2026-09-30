import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"

const DEVICE = /^[0-9a-f-]{36}$/i

export function proxy(request: NextRequest) {
  const existing = request.cookies.get("sf_device")?.value
  const deviceId = existing && DEVICE.test(existing) ? existing : crypto.randomUUID()
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set("x-sf-device", deviceId)
  const response = NextResponse.next({ request: { headers: requestHeaders } })
  if (!existing || existing !== deviceId) {
    response.cookies.set("sf_device", deviceId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 400,
    })
  }
  return response
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
}
