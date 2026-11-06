import { NextResponse } from "next/server"
import { decodeVin, groupMakes, listBrandCatalog, listBrandMakes, listMakes, listModels, listTrims, normalizeVin } from "@/lib/vehicles/vpic"
import { bodyStyleFor, sampleFor } from "@/lib/vehicles/samples"

export const runtime = "nodejs"

export async function GET(request: Request) {
  const url = new URL(request.url)
  const vin = url.searchParams.get("vin")
  if (vin !== null) {
    const normalized = normalizeVin(vin)
    if (!normalized) {
      return NextResponse.json(
        { error: { code: "vin_invalid", message: "Enter a 17-character VIN. The letters I, O, and Q are not used." } },
        { status: 400 },
      )
    }
    try {
      const decoded = await decodeVin(normalized)
      if ("error" in decoded) {
        return NextResponse.json({ error: { code: "vin_failed", message: decoded.error } }, { status: 422 })
      }
      return NextResponse.json({ vehicle: decoded.vehicle })
    } catch {
      return NextResponse.json(
        { error: { code: "vin_failed", message: "The VIN lookup is not available right now. You can still pick the year, make, and model." } },
        { status: 502 },
      )
    }
  }
  const year = Number(url.searchParams.get("year"))
  const make = url.searchParams.get("make")?.trim()
  const model = url.searchParams.get("model")?.trim()
  const vehicleClass = url.searchParams.get("class") === "motorcycle" ? "motorcycle" : "car"
  const brandOrder = url.searchParams.get("order") === "brand"
  try {
    if (brandOrder) {
      if (make) {
        const models = await listBrandCatalog(make)
        return NextResponse.json({
          order: "brand",
          models: models.map((item) => {
            const body = bodyStyleFor({ vehicleType: item.vehicleType, model: item.name })
            return { ...item, body, sample: sampleFor(body, "exterior", item.name) }
          }),
        }, { headers: { "Cache-Control": "public, max-age=3600" } })
      }
      const grouped = groupMakes(await listBrandMakes())
      return NextResponse.json(
        { order: "brand", makes: grouped.makes, popular: grouped.popular, class: "car" },
        { headers: { "Cache-Control": "public, max-age=3600" } },
      )
    }
    if (make && Number.isFinite(year) && model) {
      const trims = vehicleClass === "motorcycle" ? [] : await listTrims(year, make, model)
      return NextResponse.json({ trims })
    }
    if (make && Number.isFinite(year)) {
      const models = await listModels(year, make, vehicleClass)
      return NextResponse.json({
        models: models.map((item) => {
          const body = bodyStyleFor({ vehicleType: item.vehicleType, model: item.name })
          return {
            ...item,
            body,
            sample: sampleFor(body, "exterior", item.name),
          }
        }),
      })
    }
    const now = new Date().getFullYear() + 1
    const years = Array.from({ length: now - 1995 }, (_, index) => now - index)
    const grouped = groupMakes(await listMakes(vehicleClass))
    return NextResponse.json({ years, makes: grouped.makes, popular: grouped.popular, class: vehicleClass })
  } catch (error) {
    return NextResponse.json(
      { error: { code: "vpic_failed", message: error instanceof Error ? error.message : "NHTSA vPIC is unavailable." } },
      { status: 502 },
    )
  }
}
