import { cookies, headers } from "next/headers"
import { prisma } from "@/lib/db"
import { readUserToken } from "@/lib/session"
import { ensureReady } from "@/lib/bootstrap"

const DEVICE = /^[0-9a-f-]{36}$/i

export async function getActor() {
  await ensureReady()
  const jar = await cookies()
  const headerId = (await headers()).get("x-sf-device")
  let deviceId = jar.get("sf_device")?.value
  let needsDeviceCookie = false
  if (!deviceId || !DEVICE.test(deviceId)) {
    deviceId = headerId && DEVICE.test(headerId) ? headerId : crypto.randomUUID()
    needsDeviceCookie = true
  }
  const session = await readUserToken(jar.get("sf_user")?.value)
  const user = session
    ? await prisma.user.findUnique({ where: { id: session.uid } })
    : null
  await prisma.device.upsert({
    where: { id: deviceId },
    create: { id: deviceId, userId: user?.id },
    update: user ? { userId: user.id } : {},
  })
  return { deviceId, user, needsDeviceCookie }
}

export function clientIp(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")
  if (forwarded) return forwarded.split(",")[0]?.trim() || "local"
  return request.headers.get("x-real-ip") || "local"
}
