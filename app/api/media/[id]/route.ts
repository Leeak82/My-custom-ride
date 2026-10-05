import sharp from "sharp"
import { readMedia, mediaExists } from "@/lib/media"
import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { trackRequest } from "@/lib/analytics"
import { decorateDisplay } from "@/lib/images"
import { prisma } from "@/lib/db"
import { isUnlimitedRenderEmail } from "@/lib/billing"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export function downloadFilename(row: { id: string; optionsJson: string; carLabel: string | null; productId: string }, compare = false) {
  let vehicle = ""
  try { const parsed = JSON.parse(row.optionsJson); vehicle = [parsed?._vehicle?.make, parsed?._vehicle?.model].filter(Boolean).join("-") } catch { /* use label */ }
  const raw = [vehicle || row.carLabel || "", row.productId].filter(Boolean).join("-")
  const slug = raw.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80).replace(/-$/g, "")
  return `${slug ? `mycustomride-${slug}` : `mycustomride-${row.id}`}${compare ? "-before-after" : ""}.jpg`
}

/** Free stacked mods ("stack") follow the entitlement of the charged render at the root of their build. */
async function rootEntitlement(parentRenderId: string | null) {
  let current = parentRenderId
  for (let i = 0; i < 12 && current; i++) {
    const parent: { entitlement: string; parentRenderId: string | null } | null = await prisma.render.findUnique({ where: { id: current }, select: { entitlement: true, parentRenderId: true } })
    if (!parent) return null
    if (parent.entitlement !== "stack" && parent.entitlement !== "cache") return parent.entitlement
    current = parent.parentRenderId
  }
  return null
}

async function activePlan(userId: string) {
  const sub = await prisma.subscription.findUnique({ where: { userId } })
  return sub?.status === "active"
}

export async function shouldWatermark(row: { entitlement: string; userId: string | null; parentRenderId?: string | null }) {
  if (row.userId) {
    const user = await prisma.user.findUnique({ where: { id: row.userId }, select: { email: true } })
    if (isUnlimitedRenderEmail(user?.email)) return false
  }
  let entitlement = row.entitlement
  if (entitlement === "stack") entitlement = (await rootEntitlement(row.parentRenderId ?? null)) ?? "stack"
  if (["guest", "intro"].includes(entitlement)) return true
  if (entitlement === "plan" || entitlement === "topup") return false
  if ((entitlement === "bonus" || entitlement === "cache" || entitlement === "stack") && row.userId) {
    return !(await activePlan(row.userId))
  }
  return true
}

async function bestStored(row: { imagePath: string; displayPath: string }) {
  if (await mediaExists(row.imagePath)) return readMedia(row.imagePath)
  if (await mediaExists(row.displayPath)) return readMedia(row.displayPath)
  throw new Error("missing")
}

export async function compareImage(row: { parentRenderId: string | null; uploadId: string; demo: boolean }, after: Buffer, watermark: boolean): Promise<Buffer> {
  const upload = await prisma.upload.findUnique({ where: { id: row.uploadId } })
  if (!upload || !(await mediaExists(upload.path))) throw new Error("missing_original_upload")
  const beforeBytes = await sharp(await readMedia(upload.path)).rotate().jpeg().toBuffer()
  const afterBytes = await sharp(after).rotate().jpeg().toBuffer()
  const a = await sharp(afterBytes).metadata()
  const height = Math.max(1, a.height || 1024)
  const left = await sharp(beforeBytes).resize({ height }).jpeg().toBuffer()
  let right: Buffer = await sharp(afterBytes).resize({ height }).jpeg().toBuffer()
  if (watermark) right = await decorateDisplay(right, { watermark: true, demo: row.demo })
  const lm = await sharp(left).metadata(); const rm = await sharp(right).metadata(); const divider = 4
  const label = (text: string) => Buffer.from(`<svg width="150" height="42" xmlns="http://www.w3.org/2000/svg"><rect width="150" height="42" rx="20" fill="#000" fill-opacity=".7"/><text x="75" y="27" text-anchor="middle" fill="#fff" font-family="Arial" font-size="18">${text}</text></svg>`)
  const out: Buffer = await sharp({ create: { width: (lm.width||1)+(rm.width||1)+divider, height, channels: 3, background: "#C6FF00" } }).composite([{input:left,left:0,top:0},{input:right,left:(lm.width||1)+divider,top:0},{input:label("BEFORE"),left:16,top:16},{input:label("AFTER"),left:(lm.width||1)+divider+16,top:16}]).jpeg({quality:90}).toBuffer()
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
    if (layout === "compare") {
      try { file = await compareImage(row, after, watermark) }
      catch (error) {
        if (error instanceof Error && error.message === "missing_original_upload") return NextResponse.json({ error: { code: "missing_original", message: "The original upload is no longer available for before/after." } }, { status: 409 })
        throw error
      }
    } else file = watermark ? await decorateDisplay(after, { watermark: true, demo: row.demo }) : after
  } else if (sharedView) file = await decorateDisplay(await readMedia(await mediaExists(row.imagePath) ? row.imagePath : row.displayPath), { watermark: true, demo: row.demo })
  else file = await readMedia(row.displayPath)
  const headers = new Headers({ "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600" })
  if (download) { headers.set("Content-Disposition", `attachment; filename="${downloadFilename(row, layout === "compare")}"`); if (actor && !prefetch) await trackRequest(request, "before_after_downloaded", { category: row.category, part: row.productId, layout }, actor.deviceId) }
  return new NextResponse(new Uint8Array(file), { headers })
}
