import { NextResponse } from "next/server"
import { listMakes, listModels, listTrims } from "@/lib/vehicles/vpic"
import { bodyStyleFor, sampleFor } from "@/lib/vehicles/samples"

export const runtime = "nodejs"

export async function GET(request: Request) {
  const url = new URL(request.url)
  const year = Number(url.searchParams.get("year"))
  const make = url.searchParams.get("make")?.trim()
  const model = url.searchParams.get("model")?.trim()
  try {
    if (make && Number.isFinite(year) && model) {
      const trims = await listTrims(year, make, model)
      return NextResponse.json({ trims })
    }
    if (make && Number.isFinite(year)) {
      const models = await listModels(year, make)
      return NextResponse.json({
        models: models.map((item) => ({
          ...item,
          body: bodyStyleFor({ vehicleType: item.vehicleType, model: item.name }),
          sample: sampleFor(bodyStyleFor({ vehicleType: item.vehicleType, model: item.name }), "exterior"),
        })),
      })
    }
    const now = new Date().getFullYear() + 1
    const years = Array.from({ length: now - 1995 }, (_, index) => now - index)
    const makes = await listMakes()
    return NextResponse.json({ years, makes })
  } catch (error) {
    return NextResponse.json(
      { error: { code: "vpic_failed", message: error instanceof Error ? error.message : "NHTSA vPIC is unavailable." } },
      { status: 502 },
    )
  }
}
