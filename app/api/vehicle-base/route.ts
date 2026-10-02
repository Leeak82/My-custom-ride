import { NextResponse } from "next/server"
import { getActor, clientIp } from "@/lib/actor"
import { saveUpload, JobError } from "@/lib/render-job"
import { fail, withDevice } from "@/lib/respond"
import { prepareVehicleBase } from "@/lib/vehicle-base"
import { parseRideRequest } from "@/lib/vehicles/popular"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

export async function POST(request: Request) {
  const actor = await getActor()
  try {
    const parsed = parseRideRequest(await request.json().catch(() => null))
    if ("error" in parsed) throw new JobError(400, "bad_vehicle", parsed.error)
    const prepared = await prepareVehicleBase({ ...parsed, deviceId: actor.deviceId })
    if (prepared.status === "pending") {
      return withDevice(NextResponse.json({ status: "pending" }), actor.deviceId, actor.needsDeviceCookie)
    }
    const upload = await saveUpload({
      deviceId: actor.deviceId,
      userId: actor.user?.id ?? null,
      bytes: prepared.bytes,
      mime: "image/jpeg",
      kind: "exterior",
      ip: clientIp(request),
    })
    return withDevice(
      NextResponse.json({
        status: "ready",
        source: prepared.source,
        credit: prepared.credit,
        note: prepared.note,
        demo: prepared.demo,
        upload: {
          id: upload.id,
          width: upload.width,
          height: upload.height,
          kind: upload.kind,
          url: `/api/uploads/${upload.id}`,
          headOn: upload.headOn,
          calipersHidden: upload.calipersHidden,
        },
        vehicle: {
          year: parsed.year,
          make: parsed.make,
          model: parsed.model,
          trim: parsed.trim,
          color: parsed.color,
          body: prepared.body,
          class: parsed.vehicleClass,
          listed: true,
        },
      }),
      actor.deviceId,
      actor.needsDeviceCookie,
    )
  } catch (error) {
    return withDevice(await fail(error), actor.deviceId, actor.needsDeviceCookie)
  }
}
