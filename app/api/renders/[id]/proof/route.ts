import { readMedia, mediaExists } from "@/lib/media"
import sharp from "sharp"
import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { prisma } from "@/lib/db"
import { proofPdf } from "@/lib/proof-pdf"
import { fail, withDevice } from "@/lib/respond"
import { JobError } from "@/lib/render-job"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getActor()
  try {
    const { id } = await context.params
    const row = await prisma.render.findUnique({ where: { id } })
    if (!row) throw new JobError(404, "missing_render", "That render is not on this account.")
    const owns = row.deviceId === actor.deviceId || (actor.user && row.userId === actor.user.id)
    if (!owns) throw new JobError(404, "missing_render", "That render is not on this account.")
    if (row.category !== "fleet") throw new JobError(400, "not_fleet", "Proof PDFs are for fleet logo renders.")
    const path = await mediaExists(row.imagePath) ? row.imagePath : row.displayPath
    if (!(await mediaExists(path))) throw new JobError(404, "missing_render", "The proof image is missing.")
    const jpeg = await readMedia(path)
    const meta = await sharp(jpeg).metadata()
    let options: { placement?: string; company?: string; phone?: string; website?: string } = {}
    try {
      options = JSON.parse(row.optionsJson) as typeof options
    } catch {
      options = {}
    }
    const lines = [
      options.placement ? `Placement: ${options.placement}` : "",
      options.company ? `Company: ${options.company}` : "",
      options.phone ? `Phone: ${options.phone}` : "",
      options.website ? `Website: ${options.website}` : "",
      row.demo ? "Demo preview. This is not a model edit." : "",
      row.commercial ? "Made with commercial use on the account that rendered it." : "Personal preview. Commercial use needs Business.",
    ].filter(Boolean)
    const pdf = proofPdf({
      jpeg,
      width: meta.width ?? 1,
      height: meta.height ?? 1,
      title: row.label,
      lines,
    })
    return withDevice(
      new NextResponse(new Uint8Array(pdf), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="my-custom-ride-proof-${row.id}.pdf"`,
        },
      }),
      actor.deviceId,
      actor.needsDeviceCookie,
    )
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}

