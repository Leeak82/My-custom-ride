export type BodyStyle = "sedan" | "coupe" | "hatch" | "wagon" | "suv" | "van" | "truck" | "unknown"

export type BodySample = {
  body: BodyStyle
  kind: "exterior" | "interior"
  src: string
  label: string
  note: string
}

const SAMPLES: BodySample[] = [
  {
    body: "sedan",
    kind: "exterior",
    src: "/samples/sedan.jpg",
    label: "Sample sedan",
    note: "A stand-in photo for a sedan body. It is not a photo of the car you picked.",
  },
  {
    body: "coupe",
    kind: "exterior",
    src: "/samples/porsche.jpg",
    label: "Sample coupe",
    note: "A stand-in photo for a coupe body. It is not a photo of the car you picked.",
  },
  {
    body: "truck",
    kind: "exterior",
    src: "/samples/ram-side.jpg",
    label: "Sample pickup",
    note: "A catalog photo of a Ram. It is not a photo of the truck you picked unless that is this Ram.",
  },
  {
    body: "sedan",
    kind: "interior",
    src: "/samples/cabin.jpg",
    label: "Sample cabin",
    note: "A stand-in cabin photo. It is not the interior of the car you picked.",
  },
  {
    body: "coupe",
    kind: "interior",
    src: "/samples/cabin.jpg",
    label: "Sample cabin",
    note: "A stand-in cabin photo. It is not the interior of the car you picked.",
  },
  {
    body: "truck",
    kind: "interior",
    src: "/samples/ram-cabin.jpg",
    label: "Sample truck cabin",
    note: "A photo of a Ram cabin. It is not the interior of the truck you picked unless that is this Ram.",
  },
]

const COUPE_MODELS = ["mustang", "camaro", "corvette", "brz", "gr86", "86", "supra", "mx-5", "miata", "911", "cayman"]

export function bodyStyleFor(input: { vehicleType?: string | null; model?: string | null; trim?: string | null; body?: string | null }): BodyStyle {
  const fromTrim = (input.body || "").toLowerCase()
  if (fromTrim === "sedan" || fromTrim === "coupe" || fromTrim === "hatch" || fromTrim === "wagon" || fromTrim === "suv" || fromTrim === "van" || fromTrim === "truck") {
    return fromTrim
  }
  const model = (input.model || "").toLowerCase()
  const trim = (input.trim || "").toLowerCase()
  if (trim.includes("coupe") || COUPE_MODELS.some((name) => model === name || model.includes(name))) return "coupe"
  if (input.vehicleType === "truck" || model.includes("f-150") || model.includes("silverado") || model.includes("1500")) return "truck"
  if (input.vehicleType === "mpv") return "suv"
  if (input.vehicleType === "passenger car") return "sedan"
  return "unknown"
}

export function sampleFor(body: BodyStyle, kind: "exterior" | "interior"): BodySample | null {
  return SAMPLES.find((sample) => sample.body === body && sample.kind === kind) ?? null
}
