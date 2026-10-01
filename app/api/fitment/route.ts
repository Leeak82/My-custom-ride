import { NextResponse } from "next/server"
import { getActor } from "@/lib/actor"
import { trackRequest } from "@/lib/analytics"
import { lookupFitment } from "@/lib/fitment"
import { withDevice } from "@/lib/respond"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const url = new URL(request.url)
  const year = Number(url.searchParams.get("year"))
  const actor = await getActor()
  const spec = await lookupFitment({
    year: Number.isFinite(year) ? year : null,
    make: url.searchParams.get("make"),
    model: url.searchParams.get("model"),
    trim: url.searchParams.get("trim"),
    class: url.searchParams.get("class") === "motorcycle" ? "motorcycle" : "car",
  })
  await trackRequest(request, "fitment_checked", { result: spec.source === "none" ? "none" : "found" }, actor.deviceId)
  return withDevice(NextResponse.json({ spec }), actor.deviceId, actor.needsDeviceCookie)
}
