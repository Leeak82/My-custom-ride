import { randomBytes } from "crypto"
import sharp from "sharp"
import { appUrl } from "@/lib/config"
import { prisma } from "@/lib/db"
import { mediaExists, readMedia } from "@/lib/media"
import { JobError } from "@/lib/render-job"

export const RATE_MY_RIDE_CAPTION = "Rate my ride! Built on My Custom Ride #RateMyRide"

export function facebookSharer(pageUrl: string, text = RATE_MY_RIDE_CAPTION) {
  const share = new URL("https://www.facebook.com/sharer/sharer.php")
  share.searchParams.set("u", pageUrl)
  share.searchParams.set("quote", text)
  return share.toString()
}

export function requestOrigin(request: Request) {
  const forwarded = request.headers.get("x-forwarded-host") || request.headers.get("host")
  if (!forwarded) return appUrl()
  const proto = request.headers.get("x-forwarded-proto") || "https"
  return `${proto}://${forwarded.split(",")[0].trim()}`
}

/** After image, covered to the Facebook link card, with the MCR mark. */
export async function renderRateCard(after: Buffer) {
  const fitted = await sharp(after)
    .rotate()
    .resize(1200, 630, { fit: "cover", position: "attention" })
    .jpeg({ quality: 86 })
    .toBuffer()
  const mark = await sharp(Buffer.from(mcrMarkSvg())).png().toBuffer()
  return sharp(fitted)
    .composite([{ input: mark, gravity: "southeast" }])
    .jpeg({ quality: 86 })
    .toBuffer()
}

export async function createRateMyRide(input: { renderId: string; deviceId: string; userId?: string | null }) {
  const row = await prisma.render.findFirst({
    where: {
      id: input.renderId,
      OR: input.userId ? [{ deviceId: input.deviceId }, { userId: input.userId }] : [{ deviceId: input.deviceId }],
    },
  })
  if (!row) throw new JobError(404, "missing_render", "That render is not on this account.")
  const shareToken = row.shareToken || randomBytes(18).toString("base64url")
  if (row.shareToken !== shareToken) {
    await prisma.render.update({ where: { id: row.id }, data: { shareToken } })
  }
  const path = (await mediaExists(row.imagePath)) ? row.imagePath : row.displayPath
  if (!(await mediaExists(path))) throw new JobError(404, "missing_render", "That render image is gone.")
  const ogBytes = await renderRateCard(await readMedia(path))
  const existing = await prisma.rateMyRideSubmission.findFirst({
    where: { renderId: row.id, status: "queued" },
    orderBy: { createdAt: "desc" },
  })
  if (existing) {
    return prisma.rateMyRideSubmission.update({
      where: { id: existing.id },
      data: { shareToken, caption: RATE_MY_RIDE_CAPTION, ogBytes },
    })
  }
  return prisma.rateMyRideSubmission.create({
    data: {
      renderId: row.id,
      shareToken,
      caption: RATE_MY_RIDE_CAPTION,
      ogBytes,
      status: "queued",
    },
  })
}

export async function rateCardForToken(token: string) {
  const submission = await prisma.rateMyRideSubmission.findFirst({
    where: { shareToken: token },
    orderBy: { createdAt: "desc" },
    select: { ogBytes: true },
  })
  if (submission?.ogBytes?.byteLength) return Buffer.from(submission.ogBytes)
  const render = await prisma.render.findUnique({ where: { shareToken: token } })
  if (!render) return null
  const path = (await mediaExists(render.imagePath)) ? render.imagePath : render.displayPath
  if (!(await mediaExists(path))) return null
  return renderRateCard(await readMedia(path))
}

function mcrMarkSvg() {
  return `<svg width="300" height="92" xmlns="http://www.w3.org/2000/svg">
    <rect width="300" height="92" rx="12" fill="#0c0d0f" fill-opacity="0.82"/>
    <text x="16" y="52" font-family="Impact, Arial Black, sans-serif" font-size="40" fill="#f7fbff">MC<tspan fill="#C6FF00">R</tspan></text>
    <text x="16" y="76" font-family="Arial, Helvetica, sans-serif" font-size="13" letter-spacing="2.2" fill="#f4f7f8">MY CUSTOM RIDE</text>
  </svg>`
}
