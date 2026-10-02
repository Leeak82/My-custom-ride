export const NEARBY_MILES = 25
export const SEARCH_RADII = [25, 50, 100] as const

export type GeoPoint = {
  lat: number
  lon: number
  city: string
  state: string
}

export type PostalCode = {
  country: "US" | "CA"
  code: string
}

const CA_POSTAL = /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z]\d[ABCEGHJ-NPRSTV-Z]\d$/

export function normalizePostal(raw: string | null | undefined): PostalCode | null {
  const compact = (raw || "").trim().toUpperCase().replace(/[\s-]/g, "")
  if (/^\d{5}$/.test(compact) || /^\d{9}$/.test(compact)) return { country: "US", code: compact.slice(0, 5) }
  if (CA_POSTAL.test(compact)) return { country: "CA", code: `${compact.slice(0, 3)} ${compact.slice(3)}` }
  return null
}

export function milesToMeters(miles: number) {
  return Math.round(miles * 1609.344)
}

const STATE_ABBR: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO",
  connecticut: "CT", delaware: "DE", "district of columbia": "DC", florida: "FL", georgia: "GA",
  hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA", kansas: "KS", kentucky: "KY",
  louisiana: "LA", maine: "ME", maryland: "MD", massachusetts: "MA", michigan: "MI", minnesota: "MN",
  mississippi: "MS", missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV", "new hampshire": "NH",
  "new jersey": "NJ", "new mexico": "NM", "new york": "NY", "north carolina": "NC", "north dakota": "ND",
  ohio: "OH", oklahoma: "OK", oregon: "OR", pennsylvania: "PA", "rhode island": "RI", "south carolina": "SC",
  "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT", vermont: "VT", virginia: "VA",
  washington: "WA", "west virginia": "WV", wisconsin: "WI", wyoming: "WY",
  alberta: "AB", "british columbia": "BC", manitoba: "MB", "new brunswick": "NB",
  "newfoundland and labrador": "NL", newfoundland: "NL", "northwest territories": "NT",
  "nova scotia": "NS", nunavut: "NU", ontario: "ON", "prince edward island": "PE",
  quebec: "QC", saskatchewan: "SK", yukon: "YT",
}

export function milesBetween(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const radius = 3958.8
  const p1 = (a.lat * Math.PI) / 180
  const p2 = (b.lat * Math.PI) / 180
  const dPhi = ((b.lat - a.lat) * Math.PI) / 180
  const dLam = ((b.lon - a.lon) * Math.PI) / 180
  const h = Math.sin(dPhi / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dLam / 2) ** 2
  return 2 * radius * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function normalizeState(value: string | null | undefined) {
  const text = (value || "").trim().toLowerCase().replace(/\./g, "")
  if (!text) return ""
  if (/^[a-z]{2}$/.test(text)) return text.toUpperCase()
  return STATE_ABBR[text] || ""
}

export function sameState(a: string | null | undefined, b: string | null | undefined) {
  const left = normalizeState(a)
  const right = normalizeState(b)
  if (!left || !right) return false
  return left === right
}

export function formatMiles(miles: number) {
  if (!Number.isFinite(miles) || miles < 0) return ""
  if (miles < 10) return `${miles.toFixed(1)} mi`
  return `${Math.round(miles)} mi`
}

export function shopCategory(tags: Record<string, string | undefined>, name: string) {
  const label = name.toLowerCase()
  if (/\btint\b/.test(label)) return "Tint"
  if (/wrap|vinyl/.test(label)) return "Wrap"
  if (/audio|stereo|speaker/.test(label)) return "Audio"
  if (/wheel|\btire|\btyre/.test(label) || tags.shop === "tyres") return "Wheels"
  if (/performance|tuning|exhaust/.test(label) || tags.craft === "car_tuning") return "Performance"
  if (/\bbody shop\b|autobody|collision|\bpaint\b/.test(label)) return "Body"
  if (tags.shop === "motorcycle" || tags.shop === "motorcycle_repair") return "Motorcycle"
  if (tags.shop === "car_parts") return "Parts"
  return "Repair"
}

const KIND_CATEGORIES: Record<string, string[]> = {
  wheels: ["Wheels", "Parts"],
  wrap: ["Wrap", "Body"],
  tint: ["Tint"],
  audio: ["Audio"],
  motorcycle: ["Motorcycle"],
  interior: ["Repair"],
  upholstery: ["Repair"],
  calipers: ["Repair"],
  underglow: ["Audio", "Performance"],
}

export function categoryMatchesKind(category: string, kind: string) {
  const wanted = KIND_CATEGORIES[kind]
  if (!wanted) return false
  return wanted.includes(category)
}

export function mapLink(lat: number, lon: number, name: string) {
  const query = encodeURIComponent(`${name} ${lat},${lon}`)
  return `https://www.google.com/maps/search/?api=1&query=${query}`
}

export function phoneHref(phone: string) {
  const digits = phone.replace(/[^\d+]/g, "")
  return digits ? `tel:${digits}` : ""
}
