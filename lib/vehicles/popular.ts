import type { VehicleClass } from "@/lib/catalog"
import { licensedRideSample } from "@/lib/vehicles/samples"

export const RIDE_COLORS = ["Black", "White", "Silver", "Gray", "Red", "Blue", "Green", "Orange", "Yellow"] as const
export type RideColor = (typeof RIDE_COLORS)[number]

export type RideBody = "truck" | "suv" | "sedan" | "coupe" | "motorcycle"

export type RidePick = {
  id: string
  year: number
  make: string
  model: string
  color: RideColor
  vehicleClass: VehicleClass
  body: RideBody
  popular?: boolean
  trim?: string
  photo?: string
  credit?: string
}

const POPULAR_RIDES: RidePick[] = [
  ride("ram-1500", 2024, "Ram", "1500", "White", "car", "truck", true, "/rides/ram-1500-2024-white.webp"),
  ride("f-150", 2024, "Ford", "F-150", "Blue", "car", "truck", true, "/rides/f-150-2024-blue.webp"),
  ride("silverado", 2024, "Chevrolet", "Silverado", "Black", "car", "truck", true, "/rides/chevrolet-silverado-2024-black.webp"),
  ride("tacoma", 2024, "Toyota", "Tacoma", "Silver", "car", "truck", true, "/rides/toyota-tacoma-2024-silver.webp"),
  ride("civic", 2024, "Honda", "Civic", "Red", "car", "sedan", true, "/rides/honda-civic-2024-red.webp"),
  ride("mustang", 2024, "Ford", "Mustang", "Orange", "car", "coupe", true, "/rides/ford-mustang-2024-orange.webp"),
  ride("camaro", 2024, "Chevrolet", "Camaro", "Yellow", "car", "coupe", true, "/rides/chevrolet-camaro-2024-yellow.webp"),
  ride("wrangler", 2024, "Jeep", "Wrangler", "Green", "car", "suv", true, "/rides/jeep-wrangler-2024-green.webp"),
  ride("model-3", 2024, "Tesla", "Model 3", "White", "car", "sedan", true, "/rides/tesla-model-3-2024-white.webp"),
  ride("mt-07", 2024, "Yamaha", "MT-07", "Yellow", "motorcycle", "motorcycle", true, "/samples/motorcycle-mt07.jpg"),
]

const MORE_RIDES: RidePick[] = [
  ride("tundra", 2024, "Toyota", "Tundra", "White", "car", "truck"),
  ride("sierra", 2024, "GMC", "Sierra", "Black", "car", "truck"),
  ride("ranger", 2024, "Ford", "Ranger", "Gray", "car", "truck"),
  ride("colorado", 2024, "Chevrolet", "Colorado", "Red", "car", "truck"),
  ride("gladiator", 2024, "Jeep", "Gladiator", "Green", "car", "truck"),
  ride("bronco", 2024, "Ford", "Bronco", "Orange", "car", "suv"),
  ride("4runner", 2024, "Toyota", "4Runner", "White", "car", "suv"),
  ride("rav4", 2024, "Toyota", "RAV4", "Blue", "car", "suv"),
  ride("cr-v", 2024, "Honda", "CR-V", "Silver", "car", "suv"),
  ride("model-y", 2024, "Tesla", "Model Y", "Red", "car", "suv"),
  ride("tahoe", 2024, "Chevrolet", "Tahoe", "Black", "car", "suv"),
  ride("grand-cherokee", 2024, "Jeep", "Grand Cherokee", "White", "car", "suv"),
  ride("camry", 2024, "Toyota", "Camry", "Silver", "car", "sedan"),
  ride("accord", 2024, "Honda", "Accord", "Blue", "car", "sedan"),
  ride("charger", 2023, "Dodge", "Charger", "Black", "car", "sedan"),
  ride("challenger", 2023, "Dodge", "Challenger", "Orange", "car", "coupe"),
  ride("corvette", 2024, "Chevrolet", "Corvette", "Yellow", "car", "coupe"),
  ride("supra", 2024, "Toyota", "Supra", "Red", "car", "coupe"),
  ride("brz", 2024, "Subaru", "BRZ", "Blue", "car", "coupe"),
  ride("golf-gti", 2024, "Volkswagen", "Golf GTI", "Red", "car", "sedan"),
  ride("yzf-r1", 2024, "Yamaha", "YZF-R1", "Blue", "motorcycle", "motorcycle"),
  ride("ninja-400", 2024, "Kawasaki", "Ninja 400", "Green", "motorcycle", "motorcycle"),
  ride("cbr600rr", 2024, "Honda", "CBR600RR", "Red", "motorcycle", "motorcycle"),
  ride("sportster", 2024, "Harley-Davidson", "Sportster", "Black", "motorcycle", "motorcycle"),
  ride("africa-twin", 2024, "Honda", "Africa Twin", "White", "motorcycle", "motorcycle"),
  ride("z650", 2024, "Kawasaki", "Z650", "Green", "motorcycle", "motorcycle"),
]

export const RIDE_CATALOG: RidePick[] = [...POPULAR_RIDES, ...MORE_RIDES]

export const RIDE_COLOR_HEX: Record<RideColor, string> = {
  Black: "#1c1e22",
  White: "#f4f5f7",
  Silver: "#c5c9d1",
  Gray: "#8b9098",
  Red: "#c5362c",
  Blue: "#2c5fbe",
  Green: "#2d7a46",
  Orange: "#e06a1a",
  Yellow: "#e0b31a",
}

const YEAR_MIN = 1990

export function popularRides() {
  return POPULAR_RIDES.map(displayRide)
}

export function displayRide(ride: RidePick): RidePick {
  const sample = licensedRideSample(ride.make, ride.model)
  if (!sample) return ride
  return { ...ride, photo: sample.src, credit: sample.credit }
}

export function rideLabel(ride: Pick<RidePick, "year" | "make" | "model" | "trim">) {
  return [ride.year, ride.make, ride.model, ride.trim].filter(Boolean).join(" ")
}

/** Blank search keeps the tap-and-go grid. A typed year replaces the default year. */
export function searchRides(query: string, catalog: RidePick[] = RIDE_CATALOG): RidePick[] {
  const raw = query.trim()
  if (!raw) return popularRides()
  const yearMatch = raw.match(/\b(19|20)\d{2}\b/)
  const year = yearMatch ? clampRideYear(Number(yearMatch[0])) : null
  const tokens = raw
    .replace(/\b(19|20)\d{2}\b/g, " ")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 0)
  const matches = catalog.filter((ride) => {
    const hay = fold(`${ride.make} ${ride.model} ${ride.body} ${ride.vehicleClass}`)
    return tokens.every((token) => hay.includes(fold(token)))
  })
  return matches
    .slice()
    .sort((a, b) => Number(Boolean(b.popular)) - Number(Boolean(a.popular)) || a.make.localeCompare(b.make) || a.model.localeCompare(b.model))
    .slice(0, 12)
    .map((ride) => displayRide(year ? { ...ride, year } : ride))
}

export function vehicleBaseKey(input: { year: number; make: string; model: string; color: string }) {
  return [input.year, fold(input.make), fold(input.model), fold(input.color || "white")].join("|")
}

export function studioBasePrompt(input: { year: number; make: string; model: string; color: string; vehicleClass: VehicleClass }) {
  const noun = input.vehicleClass === "motorcycle" ? "motorcycle" : "vehicle"
  return [
    `A clean studio photograph of one ${input.year} ${input.make} ${input.model} in ${input.color}, a ${noun}.`,
    "Three-quarter front view, parked, plain light gray seamless background, soft even lighting.",
    "No people, no text, no watermark, no extra vehicles, photorealistic.",
  ].join(" ")
}

export function normalizeRideColor(value: unknown): RideColor {
  const text = String(value ?? "").trim().toLowerCase()
  return RIDE_COLORS.find((color) => color.toLowerCase() === text) ?? "White"
}

export function clampRideYear(value: number) {
  const max = new Date().getFullYear() + 1
  if (!Number.isInteger(value)) return max
  return Math.min(max, Math.max(YEAR_MIN, value))
}

export type RideRequest = {
  year: number
  make: string
  model: string
  trim: string
  color: RideColor
  vehicleClass: VehicleClass
  retry: boolean
}

export function parseRideRequest(body: unknown): RideRequest | { error: string } {
  if (!body || typeof body !== "object") return { error: "Choose a vehicle first." }
  const record = body as Record<string, unknown>
  const year = clampRideYear(Number(record.year))
  const make = cleanName(record.make)
  const model = cleanName(record.model)
  const trim = cleanName(record.trim)
  if (!make || !model) return { error: "Choose a make and a model." }
  if (!yearOk(record.year)) return { error: "Enter a year from 1990 on." }
  return {
    year,
    make,
    model,
    trim,
    color: normalizeRideColor(record.color),
    vehicleClass: record.class === "motorcycle" || record.vehicleClass === "motorcycle" ? "motorcycle" : "car",
    retry: record.retry === true,
  }
}

export function catalogBody(make: string, model: string): RideBody | null {
  const found = RIDE_CATALOG.find((ride) => fold(ride.make) === fold(make) && fold(ride.model) === fold(model))
  return found?.body ?? null
}

function ride(
  id: string,
  year: number,
  make: string,
  model: string,
  color: RideColor,
  vehicleClass: VehicleClass,
  body: RideBody,
  popular = false,
  photo?: string,
): RidePick {
  return { id, year, make, model, color, vehicleClass, body, popular, photo }
}

function fold(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "")
}

function cleanName(value: unknown) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim()
  if (!text || text.length > 40) return ""
  if (!/^[A-Za-z0-9][A-Za-z0-9 .'+-]*$/.test(text)) return ""
  return text
}

function yearOk(value: unknown) {
  const year = Number(value)
  const max = new Date().getFullYear() + 1
  return Number.isInteger(year) && year >= YEAR_MIN && year <= max
}
