import sharp from "sharp"
import { readMedia, mediaExists } from "@/lib/media"
import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { trackRequest } from "@/lib/analytics"
import { decorateDisplay } from "@/lib/images"
import { prisma } from "@/lib/db"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export function downloadFilename(row: { id: string; optionsJson: string; carLabel: string | null; productId: string }, compare = false) {
  let vehicle = ""
  try { const parsed = JSON.parse(row.optionsJson); vehicle = [parsed?._vehicle?.make, parsed?._vehicle?.model].filter(Boolean).join("-") } catch { /* use label */ }
  const raw = [vehicle || row.carLabel || "", row.productId].filter(Boolean).join("-")
  const slug = raw.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80).replace(/-$/g, "")
  return `${slug ? `mycustomride-${slug}` : `mycustomride-${row.id}`}${compare ? "-before-after" : ""}.jpg`
}

async function shouldWatermark(row: { entitlement: string; userId: string | null }) {
  if (["guest", "intro", "cache"].includes(row.entitlement)) return true
  if (row.entitlement === "plan" || row.entitlement === "topup") return false
  if (row.entitlement === "bonus" && row.userId) {
    const sub = await prisma.subscription.findUnique({ where: { userId: row.userId } })
    return sub?.status !== "active"
  }
  return true
}

async function bestStored(row: { imagePath: string; displayPath: string }) {
  const candidates = await Promise.all([row.imagePath, row.displayPath].map(async path => await mediaExists(path) ? { path, bytes: await readMedia(path) } : null))
  const present = candidates.filter((v): v is { path: string; bytes: Buffer } => Boolean(v))
  if (!present.length) throw new Error("missing")
  const sized = await Promise.all(present.map(async item => ({ ...item, meta: await sharp(item.bytes).metadata() })))
  sized.sort((a,b) => ((b.meta.width||0)*(b.meta.height||0))-((a.meta.width||0)*(a.meta.height||0)))
  return sized[0].bytes
}

async function compareImage(row: { parentRenderId: string | null; uploadId: string; demo: boolean }, after: Buffer, watermark: boolean): Promise<Buffer> {
  const before = row.parentRenderId ? await prisma.render.findUnique({ where: { id: row.parentRenderId } }) : null
  const upload = !before ? await prisma.upload.findUnique({ where: { id: row.uploadId } }) : null
  const beforeBytes = before ? await bestStored(before) : upload ? await readMedia(upload.path) : after
  const a = await sharp(after).metadata(); const b = await sharp(beforeBytes).metadata()
  const height = Math.max(1, Math.min(a.height || 1024, b.height || 1024))
  const left = await sharp(beforeBytes).resize({ height }).jpeg().toBuffer(); const right = await sharp(after).resize({ height }).jpeg().toBuffer()
  const lm = await sharp(left).metadata(); const rm = await sharp(right).metadata(); const divider = 4
  const label = (text: string) => Buffer.from(`<svg width="150" height="42" xmlns="http://www.w3.org/2000/svg"><rect width="150" height="42" rx="20" fill="#000" fill-opacity=".7"/><text x="75" y="27" text-anchor="middle" fill="#fff" font-family="Arial" font-size="18">${text}</text></svg>`)
  let out: Buffer = await sharp({ create: { width: (lm.width||1)+(rm.width||1)+divider, height, channels: 3, background: "#C6FF00" } }).composite([{input:left,left:0,top:0},{input:right,left:(lm.width||1)+divider,top:0},{input:label("BEFORE"),left:16,top:16},{input:label("AFTER"),left:(lm.width||1)+divider+16,top:16}]).jpeg({quality:90}).toBuffer()
  if (watermark) out = await decorateDisplay(out, { watermark: true, demo: row.demo })
  return out
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  const url = new URL(request.url); const token = url.searchParams.get("t"); const download = url.searchParams.get("download"); const prefetch = url.searchParams.get("prefetch") === "1"; const trackOnly = url.searchParams.get("track") === "1"; const layout = url.searchParams.get("layout") === "compare" ? "compare" : "photo"
  const actor = await getActor().catch(() => null); const row = await prisma.render.findUnique({ where: { id } })
  if (!row || !(await mediaExists(row.displayPath))) return NextResponse.json({ error: { code: "missing", message: "Render not found." } }, { status: 404 })
  const owns = actor && (row.deviceId === actor.deviceId || (actor.user && row.userId === actor.user.id)); const shared = Boolean(token && row.shareToken === token)
  const childShare = !owns && !shared && token ? await prisma.render.findFirst({ where: { shareToken: token, parentRenderId: row.id } }) : null
  if (!owns && !shared && !childShare) return NextResponse.json({ error: { code: "private", message: "This render is private." } }, { status: 404 })
  if (trackOnly && download && actor) {
    await trackRequest(request, "before_after_downloaded", { category: row.category, part: row.productId, layout }, actor.deviceId)
    return new NextResponse(null, { status: 204 })
  }
  const sharedView = Boolean(shared || childShare); let file: Buffer
  if (download && owns) {
    const watermark = await shouldWatermark(row); const after = await bestStored(row)
    file = layout === "compare" ? await compareImage(row, after, watermark) : watermark ? await decorateDisplay(after, { watermark: true, demo: row.demo }) : after
  } else if (sharedView) file = await decorateDisplay(await readMedia(await mediaExists(row.imagePath) ? row.imagePath : row.displayPath), { watermark: true, demo: row.demo })
  else file = await readMedia(row.displayPath)
  const headers = new Headers({ "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600" })
  if (download) { headers.set("Content-Disposition", `attachment; filename="${downloadFilename(row, layout === "compare")}"`); if (actor && !prefetch) await trackRequest(request, "before_after_downloaded", { category: row.category, part: row.productId, layout }, actor.deviceId) }
  return new NextResponse(new Uint8Array(file), { headers })
}
