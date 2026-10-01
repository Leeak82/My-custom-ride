import type { Product, VehicleQuery } from "@/lib/catalog"

export type ResolvedFitment =
  | { kind: "universal" }
  | { kind: "bodies"; bodies: string[] }
  | { kind: "ymm" }

const WATCHED = new Set(["bodykit", "lights", "stance", "audio"])

export function resolvedFitment(product: Product): ResolvedFitment {
  if (product.fitment?.kind === "bodies") {
    return { kind: "bodies", bodies: product.fitment.bodies.map((body) => body.toLowerCase()) }
  }
  if (product.fitment?.kind === "universal") return { kind: "universal" }
  if (product.fitment?.kind === "ymm" || product.vehicles?.length) return { kind: "ymm" }
  return { kind: "universal" }
}

function watched(product: Product) {
  if (WATCHED.has(product.category)) return true
  return product.category === "interior" && (product.section === "seats" || product.region === "seats")
}

/**
 * A short flag for body kits, lights, seat covers, subs, and lift/lowering.
 * Year/make/model parts stay filtered by productMatchesVehicle. This does not claim a measured fit.
 */
export function compatibilityFlag(product: Product, vehicle: VehicleQuery | null | undefined): string | null {
  if (!watched(product)) return null
  const fitment = resolvedFitment(product)
  if (fitment.kind === "ymm") {
    if (!vehicle?.make) return null
    return "This listing names this vehicle. A shop still confirms the part."
  }
  if (fitment.kind === "bodies") {
    const bodies = fitment.bodies.join(", ")
    const body = vehicle?.body?.toLowerCase()
    if (!body || body === "unknown") {
      return `Listed for ${bodies}. Choose a trim to compare the body style.`
    }
    if (!fitment.bodies.includes(body)) {
      return `Listed for ${bodies}. This pick looks like a ${body}.`
    }
    return "Listed for this body style. A shop still confirms the exact kit."
  }
  if (product.category === "interior") {
    return "Custom covers are cut per vehicle. This row does not name a year, make, and model."
  }
  if (product.category === "audio") {
    return "Universal enclosure. The cargo note is an estimate, not a measurement of this car."
  }
  if (product.category === "stance") {
    return "Ride-height preview. Confirm this kit is sold for the vehicle you picked."
  }
  return "Listed as universal. It is not cut for one body."
}
