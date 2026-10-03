import { productMatchesVehicle, type Product, type VehicleQuery } from "@/lib/catalog"
import { resolvedFitment } from "@/lib/compatibility"
import { fitmentBadge, offeredWheelSizes, wontFitYour } from "@/lib/fitment/badge"
import type { FitmentSpec } from "@/lib/fitment/types"

/** Why this part cannot be selected or rendered for the confirmed vehicle. */
export function selectionBlock(
  product: Product,
  vehicle: VehicleQuery | null | undefined,
  spec: FitmentSpec | null,
  size?: string | null,
): string | null {
  const make = vehicle?.make?.trim()
  const model = vehicle?.model?.trim()
  if (!make || !model) return null
  const message = wontFitYour(make, model)
  if (!productMatchesVehicle(product, vehicle)) return message
  const fit = resolvedFitment(product)
  const body = vehicle?.body?.trim().toLowerCase()
  if (fit.kind === "bodies" && body && body !== "unknown" && !fit.bodies.includes(body)) return message
  if (product.category === "wheels" && vehicle?.listed !== false && vehicle?.class !== "motorcycle") {
    const sizes = product.sizes ?? []
    if (sizes.length && offeredWheelSizes(product.id, sizes, spec).length === 0) return message
    if (size && fitmentBadge({ productId: product.id, size, spec })?.status === "wont") return message
  }
  return null
}
