import fs from "fs"
import filePath from "node:path"
import { NextResponse } from "next/server"
import sharp from "sharp"
import { getActor } from "@/lib/actor"
import { prisma } from "@/lib/db"
import { rasterizeLogo } from "@/lib/logo-stamp"
import { logoPath } from "@/lib/paths"
import { hitRateLimit } from "@/lib/rate-limit"
import { fail, withDevice } from "@/lib/respond"
import { JobError } from "@/lib/render-job"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in to view this logo.")
    const id = new URL(request.url).searchParams.get("id") || ""
    const asset = await prisma.logoAsset.findFirst({ where: { id, userId: actor.user.id, deviceId: actor.deviceId }, select: { bytes: true, path: true } })
    const bytes = asset?.bytes?.byteLength ? Buffer.from(asset.bytes) : asset?.path && fs.existsSync(asset.path) ? fs.readFileSync(asset.path) : null
    if (!bytes) throw new JobError(404, "missing_logo", "Logo not found.")
    return withDevice(new NextResponse(new Uint8Array(bytes), { headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=3600" } }), actor.deviceId, actor.needsDeviceCookie)
  } catch (error) { return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie) }
}

export async function POST(request: Request) {
  const actor = await getActor()
  try {
    if (!actor.user) throw new JobError(401, "auth_required", "Sign in before uploading a logo.")
    if (await hitRateLimit(`logo:${actor.user.id}`, 10, 60 * 60)) {
      throw new JobError(429, "rate_limited", "Too many logo uploads this hour.")
    }
    const form = await request.formData()
    const file = form.get("file")
    if (!(file instanceof File)) throw new JobError(400, "bad_logo", "Choose a PNG, JPEG, WebP, or SVG logo.")
    if (file.size > 5 * 1024 * 1024) throw new JobError(400, "bad_logo", "Keep the logo under 5 MB.")
    const bytes = Buffer.from(await file.arrayBuffer())
    const mime = file.type || "application/octet-stream"
    let png: Buffer
    try {
      png = await rasterizeLogo(bytes, mime)
    } catch (error) {
      throw new JobError(400, "bad_logo", error instanceof Error ? error.message : "Could not read that logo.")
    }
    const meta = await sharp(png).metadata()
    const row = await prisma.logoAsset.create({
      data: {
        deviceId: actor.deviceId,
        userId: actor.user.id,
        path: "pending",
        mime: "image/png",
        width: meta.width ?? 0,
        height: meta.height ?? 0,
      },
    })
    const path = logoPath(row.id)
    try {
      fs.mkdirSync(filePath.dirname(path), { recursive: true })
      fs.writeFileSync(path, png)
    } catch {
      // The database copy is the durable logo.
    }
    const saved = await prisma.logoAsset.update({
      where: { id: row.id },
      data: { path, bytes: new Uint8Array(png) },
    })
    return withDevice(
      NextResponse.json({ id: saved.id, width: saved.width, height: saved.height, url: `/api/logo?id=${encodeURIComponent(saved.id)}` }),
      actor.deviceId,
      actor.needsDeviceCookie,
    )
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
