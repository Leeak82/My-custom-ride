export type BodyStyle = "sedan" | "coupe" | "hatch" | "wagon" | "suv" | "van" | "truck" | "convertible" | "motorcycle" | "unknown"

export type BodySample = {
  body: BodyStyle
  kind: "exterior" | "interior"
  src: string
  label: string
  note: string
}

const CABIN_NOTE =
  "A Volkswagen Golf V GTI Pirelli interior by Berlin tommy, CC BY-SA 4.0, via Wikimedia Commons. Recompressed for this app. It is a stand-in cabin, not the interior of the car you picked."

const CABIN: Omit<BodySample, "body"> = {
  kind: "interior",
  src: "/samples/golf-gti-interior.jpg",
  label: "Golf GTI cabin",
  note: CABIN_NOTE,
}

const SAMPLES: BodySample[] = [
  {
    body: "sedan",
    kind: "exterior",
    src: "/samples/sedan.jpg",
    label: "Exterior stand-in",
    note: "A stand-in offered for a sedan body. The pictured car is not identified, and it is not the car you picked.",
  },
  {
    body: "coupe",
    kind: "exterior",
    src: "/samples/porsche.jpg",
    label: "Another exterior stand-in",
    note: "A stand-in offered for a coupe body. The pictured car is not identified, and it is not the car you picked.",
  },
  {
    body: "truck",
    kind: "exterior",
    src: "/samples/ram-side.jpg",
    label: "Catalog stand-in",
    note: "A light catalog photo on a white background, offered for a pickup. The make is not readable. It is not a photo of the truck you picked.",
  },
  { body: "sedan", ...CABIN },
  { body: "coupe", ...CABIN },
  { body: "hatch", ...CABIN },
  { body: "wagon", ...CABIN },
  { body: "suv", ...CABIN },
  { body: "van", ...CABIN },
  { body: "convertible", ...CABIN },
  {
    body: "truck",
    kind: "interior",
    src: "/samples/ram-cabin.jpg",
    label: "Cabin stand-in",
    note: "A dark cabin photo offered for a pickup interior. The make is not readable. It is not the interior of the truck you picked.",
  },
  {
    body: "motorcycle",
    kind: "exterior",
    src: "/samples/motorcycle-mt07.jpg",
    label: "Sample motorcycle",
    note: "A side view of a Yamaha MT-07 by Trougnouf, CC BY 4.0, via Wikimedia Commons. It is a stand-in, not a photo of the motorcycle you picked.",
  },
]

const SPORT_SAMPLE: BodySample = {
  body: "motorcycle",
  kind: "exterior",
  src: "/samples/motorcycle-r1.jpg",
  label: "Sample sportbike",
  note: "A 2008 Yamaha YZF-R1 by PekePON, CC BY-SA 3.0 and GFDL, via Wikimedia Commons. It is a stand-in, not a photo of the motorcycle you picked.",
}

const COUPE_MODELS = ["mustang", "camaro", "corvette", "brz", "gr86", "86", "supra", "mx-5", "miata", "911", "cayman"]
const HATCH_MODELS = ["fit", "c-hr", "chr", "prius"]
const MINIVAN_MODELS = ["odyssey", "sienna"]
const KNOWN_BODY: BodyStyle[] = ["sedan", "coupe", "hatch", "wagon", "suv", "van", "truck", "convertible", "motorcycle"]

function namesModel(model: string, name: string) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`, "i").test(model)
}

export function bodyStyleFor(input: { vehicleType?: string | null; model?: string | null; trim?: string | null; body?: string | null }): BodyStyle {
  const fromTrim = (input.body || "").toLowerCase()
  if (KNOWN_BODY.includes(fromTrim as BodyStyle)) return fromTrim as BodyStyle
  if (input.vehicleType === "motorcycle") return "motorcycle"
  const model = (input.model || "").toLowerCase()
  const trim = (input.trim || "").toLowerCase()
  if (/quad cab|double cab|access cab|crew cab|ext cab|extended cab|king cab|mega cab|reg cab|regular cab/.test(trim)) return "truck"
  if (/convertible|roadster|spyder|spider/.test(trim)) return "convertible"
  if (HATCH_MODELS.some((name) => namesModel(model, name))) return "hatch"
  if (MINIVAN_MODELS.some((name) => namesModel(model, name))) return "van"
  if (trim.includes("coupe") || COUPE_MODELS.some((name) => namesModel(model, name))) return "coupe"
  if (input.vehicleType === "truck" || model.includes("f-150") || model.includes("silverado") || model.includes("1500")) return "truck"
  if (input.vehicleType === "mpv") return "suv"
  if (input.vehicleType === "passenger car") return "sedan"
  return "unknown"
}

export function sampleFor(body: BodyStyle, kind: "exterior" | "interior", model?: string | null): BodySample | null {
  if (body === "motorcycle" && kind === "exterior" && /yzf-r|r1|ninja|cbr|gsx-r|panigale/i.test(model || "")) {
    return SPORT_SAMPLE
  }
  if (body === "convertible" && kind === "exterior") {
    const coupe = SAMPLES.find((sample) => sample.body === "coupe" && sample.kind === "exterior")
    if (!coupe) return null
    return {
      ...coupe,
      body: "convertible",
      note: "An unidentified exterior stand-in for a convertible. It is not a photo of the car you picked.",
    }
  }
  return SAMPLES.find((sample) => sample.body === body && sample.kind === kind) ?? null
}
