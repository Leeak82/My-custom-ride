import { interiorSection, type Product } from "@/lib/catalog"

const NAMED: Record<string, string> = {
  Bronze: "#8C5A32",
  "Race Bronze": "#8C5A32",
  "Satin Bronze": "#8C5A32",
  "Matte Bronze": "#7A5340",
  Gold: "#C6A15B",
  Red: "#E10600",
  Yellow: "#F5D000",
  Silver: "#D5D7DC",
  "Gloss Silver": "#D5D7DC",
  "Championship White": "#F3F1EA",
  "Rally White": "#F4F1E8",
  "Diamond Dark": "#2C2E31",
  "Matte Black": "#1A1A1A",
  "Gloss Black": "#111111",
  Black: "#141414",
  "Racing White": "#F5F5F2",
  "Satin Black": "#1C1C1C",
  Anthracite: "#3E4248",
  "Carbon Grey": "#5C6168",
  Tan: "#C4A574",
  "Black with red stitch": "#1A1A1A",
  "Black leather": "#161616",
  "Wood and black": "#8A5A32",
  "Ice blue": "#7fd4ff",
  Amber: "#ffb020",
  gloss: "#111111",
  matte: "#1A1A1A",
  satin: "#1C1C1C",
}

const COLOR_WORDS: [string, string][] = [
  ["ice blue", "#7fd4ff"],
  ["amber", "#ffb020"],
  ["bronze", "#8C5A32"],
  ["gold", "#C6A15B"],
  ["silver", "#D5D7DC"],
  ["yellow", "#F2E500"],
  ["orange", "#ff6a00"],
  ["white", "#F4F1EA"],
  ["grey", "#6B6E70"],
  ["gray", "#6B6E70"],
  ["tan", "#C4A574"],
  ["camel", "#C4A574"],
  ["red", "#E10600"],
  ["black", "#141414"],
  ["blue", "#3B82F6"],
  ["green", "#16A34A"],
  ["purple", "#7C3AED"],
]

export type SpokeStyle = "six" | "five" | "ten" | "eight" | "split" | "y" | "mesh" | "rally" | "beadlock" | "multi"
export type FilmFinish = "gloss" | "matte" | "satin" | "carbon"
export type TreadStyle = "all-season" | "summer" | "winter" | "mud" | "slick"
export type LightStyle = "projector" | "signal" | "bar"
export type GraphicStyle = "stripe" | "hood" | "script" | "sticker" | "number" | "sponsor" | "mark"

export type IllustrationSpec =
  | { kind: "wheel"; spokes: SpokeStyle; color: string }
  | { kind: "tire"; tread: TreadStyle }
  | { kind: "chip"; color: string; finish: FilmFinish }
  | { kind: "tint"; vlt: number }
  | { kind: "stance"; inches: number }
  | { kind: "light"; style: LightStyle; color: string }
  | { kind: "caliper"; color: string }
  | { kind: "glow"; color: string }
  | { kind: "seat"; color: string; stitch: boolean }
  | { kind: "steering"; color: string; style: "three" | "wood" | "flat" }
  | { kind: "ambient"; color: string }
  | { kind: "body"; style: "lip" | "flare" }
  | { kind: "exhaust"; color: string }
  | { kind: "audio" }
  | { kind: "graphic"; color: string; style: GraphicStyle }
  | { kind: "logo" }
  | { kind: "shift"; color: string }
  | { kind: "plate"; color: string }
  | { kind: "headliner"; color: string }
  | { kind: "floor"; color: string }
  | { kind: "bar"; color: string }
  | { kind: "lever"; color: string }
  | { kind: "screen"; color: string }
  | { kind: "tank"; color: string }

export function licensedImageUrl(product: { imageUrl?: string | null }): string | null {
  const url = product.imageUrl?.trim() ?? ""
  if (!/^https?:\/\//i.test(url)) return null
  return url
}

export function spokeStyle(visual: string): SpokeStyle {
  const text = visual.toLowerCase()
  if (text.includes("mesh")) return "mesh"
  if (text.includes("beadlock") || text.includes("off-road")) return "beadlock"
  if (text.includes("y-shaped") || text.includes("y shaped")) return "y"
  if (text.includes("split")) return "split"
  if (text.includes("rally")) return "rally"
  if (text.includes("five")) return "five"
  if (/\bten\b|\b10\b/.test(text)) return "ten"
  if (/\beight\b|\b8\b/.test(text)) return "eight"
  if (text.includes("multi")) return "multi"
  if (text.includes("six")) return "six"
  return "multi"
}

export function filmFinish(product: Pick<Product, "model" | "visual" | "finishes">): FilmFinish {
  const text = `${product.model} ${product.visual} ${(product.finishes ?? []).join(" ")}`.toLowerCase()
  if (text.includes("carbon")) return "carbon"
  if (text.includes("satin")) return "satin"
  if (text.includes("matte") || text.includes("flat") || text.includes("suede") || text.includes("alcantara")) return "matte"
  return "gloss"
}

export function treadStyle(product: Pick<Product, "model" | "visual">): TreadStyle {
  const text = `${product.model} ${product.visual}`.toLowerCase()
  if (text.includes("slick")) return "slick"
  if (text.includes("winter") || text.includes("snow")) return "winter"
  if (text.includes("mud") || text.includes("all-terrain") || text.includes("off-road")) return "mud"
  if (text.includes("summer") || text.includes("performance")) return "summer"
  return "all-season"
}

export function partColor(product: Pick<Product, "hex" | "finishes" | "model" | "visual" | "finishName" | "category">): string {
  if (product.hex) return product.hex
  const finish = product.finishes?.[0]
  if (finish && NAMED[finish]) return NAMED[finish]
  const text = `${product.finishName ?? ""} ${product.model} ${product.visual}`.toLowerCase()
  for (const [word, hex] of COLOR_WORDS) {
    if (text.includes(word)) return hex
  }
  if (product.category === "wheels" || product.category === "mwheels") return "#C5C7CB"
  return "#9a958c"
}

function graphicStyle(product: Product): GraphicStyle {
  const text = `${product.model} ${product.visual}`.toLowerCase()
  if (text.includes("stripe")) return "stripe"
  if (text.includes("hood")) return "hood"
  if (text.includes("script")) return "script"
  if (text.includes("sticker")) return "sticker"
  if (text.includes("number")) return "number"
  if (text.includes("sponsor")) return "sponsor"
  return "mark"
}

function lightStyle(product: Product): LightStyle {
  const text = `${product.model} ${product.visual}`.toLowerCase()
  if (text.includes("signal")) return "signal"
  if (text.includes("bar") || text.includes("drl")) return "bar"
  return "projector"
}

function steeringStyle(product: Product): "three" | "wood" | "flat" {
  const text = `${product.model} ${product.visual}`.toLowerCase()
  if (text.includes("wood")) return "wood"
  if (text.includes("flat")) return "flat"
  return "three"
}

/** Illustrated thumbnail spec for a catalog product or a generic/custom option. */
export function illustrationSpec(product: Product): IllustrationSpec {
  const color = partColor(product)
  const section = interiorSection(product)
  switch (product.category) {
    case "wheels":
    case "mwheels":
      return { kind: "wheel", spokes: spokeStyle(product.visual), color }
    case "tires":
      return { kind: "tire", tread: treadStyle(product) }
    case "wrap":
    case "paint":
      return { kind: "chip", color, finish: filmFinish(product) }
    case "tint":
      return { kind: "tint", vlt: product.vlt ?? 35 }
    case "stance":
      return { kind: "stance", inches: product.inches ?? 0 }
    case "lights":
    case "mlights":
      return { kind: "light", style: lightStyle(product), color }
    case "calipers":
      return { kind: "caliper", color }
    case "underglow":
      return { kind: "glow", color }
    case "bodykit":
      return { kind: "body", style: product.visual.toLowerCase().includes("flare") ? "flare" : "lip" }
    case "exhaust":
      return { kind: "exhaust", color }
    case "audio":
      return { kind: "audio" }
    case "decal":
    case "graphics":
      return { kind: "graphic", color, style: graphicStyle(product) }
    case "fleet":
      return { kind: "logo" }
    case "bars":
      return { kind: "bar", color }
    case "levers":
      return { kind: "lever", color }
    case "screen":
      return { kind: "screen", color }
    case "tank":
      return { kind: "tank", color }
    case "mseats":
      return { kind: "seat", color, stitch: false }
    case "interior":
      if (section === "steering") return { kind: "steering", color, style: steeringStyle(product) }
      if (section === "ambient") return { kind: "ambient", color }
      if (section === "shifter") return { kind: "shift", color }
      if (section === "trim") return { kind: "plate", color }
      return { kind: "seat", color, stitch: Boolean(product.stitch) || product.visual.toLowerCase().includes("stitch") }
    case "upholstery":
      if (section === "headliner") return { kind: "headliner", color }
      if (section === "floor") return { kind: "floor", color }
      if (section === "trim") return { kind: "plate", color }
      return { kind: "seat", color, stitch: Boolean(product.stitch) || /stitch|perforat|diamond/i.test(product.visual) }
    default:
      return { kind: "chip", color, finish: filmFinish(product) }
  }
}
