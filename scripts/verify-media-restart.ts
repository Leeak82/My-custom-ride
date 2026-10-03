import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { spawn, type ChildProcess } from "node:child_process"
import { once } from "node:events"
import sharp from "sharp"
import { prisma } from "@/lib/db"
import { writeMedia } from "@/lib/media"
import { renderPath, uploadPath } from "@/lib/paths"
import { signUser } from "@/lib/session"

async function main() {
// This verification only seeds a disposable CI database and starts a local app.
const database = new URL(process.env.DATABASE_URL || "")
assert.equal(process.env.CI, "true", "Run this check in CI")
assert.equal(database.hostname, "localhost", "Use the disposable local CI database")
assert.equal(database.pathname, "/ci", "Use the disposable CI database")

const directory = fs.mkdtempSync(path.join(os.tmpdir(), "mcr-restart-"))
process.env.DATA_DIR = directory
const origin = "http://127.0.0.1:43217"
let server: ChildProcess | null = null
let userId: string | null = null

async function start() {
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "43217"], {
    env: { ...process.env, NODE_ENV: "production", IMAGE_PROVIDER: "demo" }, stdio: "inherit",
  })
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (server.exitCode !== null) throw new Error("Built app exited before becoming ready")
    try {
      const response = await fetch(`${origin}/api/health`, { signal: AbortSignal.timeout(1000) })
      if (response.ok) return
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error("Built app did not become ready")
}

async function stop() {
  if (!server || server.exitCode !== null) return
  const exited = once(server, "exit")
  server.kill("SIGTERM")
  const timer = setTimeout(() => server?.kill("SIGKILL"), 5000)
  try { await exited } finally { clearTimeout(timer); server = null }
}

async function jpeg(url: string, cookie: string, expected: Buffer) {
  const response = await fetch(`${origin}${url}`, { headers: { cookie }, signal: AbortSignal.timeout(10000) })
  assert.equal(response.status, 200, `${url} must return an image`)
  assert.equal(response.headers.get("content-type"), "image/jpeg")
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), expected)
}

try {
  const deviceId = crypto.randomUUID()
  const user = await prisma.user.create({ data: { email: `restart-${deviceId}@example.com` } })
  userId = user.id
  await prisma.device.create({ data: { id: deviceId, userId: user.id } })
  const upload = await prisma.upload.create({
    data: { deviceId, userId: user.id, path: "pending", width: 640, height: 480, mime: "image/jpeg", kind: "exterior" },
  })
  const render = await prisma.render.create({
    data: {
      deviceId, userId: user.id, uploadId: upload.id, category: "wheels", productId: "enkei-rpf1", label: "Restart verification",
      optionLabel: "White", optionsJson: "{}", prompt: "test", provider: "demo", model: "test", costUsd: 0,
      qaJson: "{}", attempts: 1, watermarked: false, photoKind: "exterior", imagePath: "pending", displayPath: "pending",
    },
  })
  const before = await sharp({ create: { width: 640, height: 480, channels: 3, background: "white" } }).jpeg().toBuffer()
  const after = await sharp({ create: { width: 640, height: 480, channels: 3, background: "green" } }).jpeg().toBuffer()
  const files = [uploadPath(upload.id), renderPath(render.id, "clean"), renderPath(render.id, "display")]
  await writeMedia(files[0], before)
  await writeMedia(files[1], after)
  await writeMedia(files[2], after)
  await prisma.upload.update({ where: { id: upload.id }, data: { path: files[0] } })
  await prisma.render.update({ where: { id: render.id }, data: { imagePath: files[1], displayPath: files[2] } })
  const token = await signUser({ uid: user.id, email: user.email })
  const cookie = `sf_user=${token}; sf_device=${deviceId}`
  const urls = [`/api/uploads/${upload.id}`, `/api/media/${render.id}`]
  await start()
  await jpeg(urls[0], cookie, before)
  await jpeg(urls[1], cookie, after)
  await stop()
  fs.rmSync(directory, { recursive: true, force: true })
  await start()
  await jpeg(urls[0], cookie, before)
  await jpeg(urls[1], cookie, after)
  for (const file of files) assert.equal(fs.existsSync(file), false)
  const privateResponse = await fetch(`${origin}${urls[1]}`, { signal: AbortSignal.timeout(10000) })
  assert.equal(privateResponse.status, 404)
  console.log("Verified: authenticated Before/After JPEGs survive app restart and complete local image loss; private images remain private.")
} finally {
  await stop()
  if (userId) {
    await prisma.render.deleteMany({ where: { userId } })
    await prisma.upload.deleteMany({ where: { userId } })
    await prisma.device.deleteMany({ where: { userId } })
    await prisma.user.delete({ where: { id: userId } })
  }
  await prisma.$disconnect()
  fs.rmSync(directory, { recursive: true, force: true })
}

}

void main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
