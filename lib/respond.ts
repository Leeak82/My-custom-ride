import { NextResponse } from "next/server"
import { cookieBase } from "@/lib/config"
import { creditSnapshot } from "@/lib/billing"
import { JobError } from "@/lib/render-job"

export function withDevice(response: NextResponse, deviceId: string, needed: boolean) {
  if (needed) {
    response.cookies.set("sf_device", deviceId, {
      ...cookieBase(),
      maxAge: 60 * 60 * 24 * 400,
    })
  }
  return response
}

export async function fail(error: unknown, deviceId?: string, userId?: string | null) {
  if (error instanceof JobError) {
    const payload: Record<string, unknown> = {
      error: { code: error.code, message: error.message },
    }
    if (deviceId && (error.code === "payment_required" || error.code === "auth_required" || error.code === "plan_required")) {
      payload.credits = await creditSnapshot(deviceId, userId ?? null)
    }
    return NextResponse.json(payload, { status: error.status })
  }
  console.error(error)
  return NextResponse.json(
    { error: { code: "internal", message: "Something went wrong. Try again." } },
    { status: 500 },
  )
}
