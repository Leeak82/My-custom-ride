import { bodyStyleFor } from "@/lib/vehicles/samples"
import type { VpicModel } from "@/lib/vehicles/vpic"

export type BrandModel = {
  name: string
  vehicleType: VpicModel["vehicleType"]
  years: number[]
}

const YEAR_START = 1996

export function brandYearSpan(now = new Date()) {
  const end = now.getFullYear() + 1
  const years: number[] = []
  for (let year = end; year >= YEAR_START; year -= 1) years.push(year)
  return years
}

function junkModel(name: string) {
  const text = name.trim()
  if (text.length < 2) return true
  if (/['"‘’“”]/.test(text)) return true
  if (!/[a-z]/i.test(text) && !/^(86|911|500|124|356|718|1500|2500|3500)$/.test(text)) return true
  return false
}

function vehicleTypeFor(name: string): VpicModel["vehicleType"] {
  const body = bodyStyleFor({ model: name })
  if (body === "truck") return "truck"
  if (body === "suv" || body === "van") return "mpv"
  if (body === "motorcycle") return "motorcycle"
  return "passenger car"
}

/** One GetModelsForMakeYear page per year, merged into brand → model → years. */
export function catalogFromYearPages(pages: { year: number; names: string[] }[]): BrandModel[] {
  const byKey = new Map<string, BrandModel>()
  for (const page of pages) {
    for (const raw of page.names) {
      const name = raw.trim()
      if (!name || junkModel(name)) continue
      const key = name.toLowerCase()
      const current = byKey.get(key)
      if (!current) {
        byKey.set(key, { name, vehicleType: vehicleTypeFor(name), years: [page.year] })
        continue
      }
      if (!current.years.includes(page.year)) current.years.push(page.year)
    }
  }
  return [...byKey.values()]
    .map((row) => ({ ...row, years: [...row.years].sort((a, b) => b - a) }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export function catalogFailureMessage() {
  return "The vehicle list is unavailable. Type the year, make, and model below."
}
