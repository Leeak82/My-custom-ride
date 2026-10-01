import type { BodyStyle } from "@/lib/vehicles/samples"
import { getProduct, productMatchesVehicle, type VehicleQuery } from "@/lib/catalog"

export type SubInches = 8 | 10 | 12 | 15
export type EnclosureType = "sealed" | "ported" | "under-seat" | "side-panel"
export type CargoBayId =
  | "sedan-trunk"
  | "hatch-cargo"
  | "suv-cargo"
  | "truck-under-seat"
  | "truck-behind-seat"
  | "van-cargo"

export type CargoBay = {
  id: CargoBayId
  label: string
  widthIn: number
  depthIn: number
  heightIn: number
  /** Always true. These are not a tape measure of the confirmed car. */
  estimate: true
}

/**
 * Usable openings rounded for a typical vehicle of that body, deliberately tight
 * so a box is not called a fit on a generous guess. Not an OEM cargo figure.
 */
export const CARGO_ESTIMATE_NOTE =
  "Estimate. Not a measurement of this car and not an OEM cargo figure."

export const CARGO_BAYS: Record<CargoBayId, CargoBay> = {
  "sedan-trunk": { id: "sedan-trunk", label: "Sedan trunk", widthIn: 40, depthIn: 32, heightIn: 16, estimate: true },
  "hatch-cargo": { id: "hatch-cargo", label: "Hatch cargo floor", widthIn: 38, depthIn: 28, heightIn: 24, estimate: true },
  "suv-cargo": { id: "suv-cargo", label: "SUV cargo area", widthIn: 44, depthIn: 36, heightIn: 32, estimate: true },
  "truck-under-seat": {
    id: "truck-under-seat",
    label: "Truck cab, under the rear seat",
    widthIn: 42,
    depthIn: 14,
    heightIn: 7,
    estimate: true,
  },
  "truck-behind-seat": {
    id: "truck-behind-seat",
    label: "Truck cab, behind the seat",
    widthIn: 48,
    depthIn: 8,
    heightIn: 18,
    estimate: true,
  },
  "van-cargo": { id: "van-cargo", label: "Van or minivan cargo", widthIn: 48, depthIn: 40, heightIn: 36, estimate: true },
}

export type BoxOuter = {
  widthIn: number
  heightIn: number
  depthIn: number
  widthLabel: string
  heightLabel: string
  depthLabel: string
}

export type AudioBox = {
  productId: string
  inches: SubInches
  enclosure: EnclosureType
  vehicleSpecific: boolean
  /** Null when the product page does not publish an outer width, height, and depth. */
  outer: BoxOuter | null
  placement: string
}

export const AUDIO_BOXES: AudioBox[] = [
  {
    productId: "audio-kicker-48tcwrt82",
    inches: 8,
    enclosure: "under-seat",
    vehicleSpecific: false,
    outer: {
      widthIn: 19 + 5 / 16,
      heightIn: 11 + 13 / 16,
      depthIn: 6 + 7 / 16,
      widthLabel: "19-5/16 in",
      heightLabel: "11-13/16 in",
      depthLabel: "6-7/16 in bottom (3-9/16 in at the top)",
    },
    placement: "Kicker lists this thin loaded box for under a seat, behind a bench, or in cargo. It is not cut for one cab.",
  },
  {
    productId: "audio-skar-sk1x8v",
    inches: 8,
    enclosure: "ported",
    vehicleSpecific: false,
    outer: {
      widthIn: 16,
      heightIn: 12,
      depthIn: 15.25,
      widthLabel: "16.00 in",
      heightLabel: "12.00 in",
      depthLabel: "15.25 in bottom (13.25 in at the top)",
    },
    placement: "Empty universal ported box. The subwoofer is not included.",
  },
  {
    productId: "audio-skar-sk1x10v",
    inches: 10,
    enclosure: "ported",
    vehicleSpecific: false,
    outer: {
      widthIn: 16.5,
      heightIn: 12.5,
      depthIn: 15.25,
      widthLabel: "16.50 in",
      heightLabel: "12.50 in",
      depthLabel: "15.25 in bottom (13.25 in at the top)",
    },
    placement: "Empty universal ported box. The subwoofer is not included.",
  },
  {
    productId: "audio-jl-tacoma-stealth",
    inches: 10,
    enclosure: "under-seat",
    vehicleSpecific: true,
    outer: null,
    placement:
      "JL lists this for the storage pocket behind the passenger-side rear seat of a 2016–2023 Tacoma Double Cab. Outer dimensions are not on that page.",
  },
  {
    productId: "audio-skar-sk1x12v",
    inches: 12,
    enclosure: "ported",
    vehicleSpecific: false,
    outer: {
      widthIn: 20.5,
      heightIn: 14.25,
      depthIn: 18,
      widthLabel: "20.50 in",
      heightLabel: "14.25 in",
      depthLabel: "18.00 in bottom (16.00 in at the top)",
    },
    placement: "Empty universal ported box. The subwoofer is not included.",
  },
  {
    productId: "audio-jl-cs112lg-tw3",
    inches: 12,
    enclosure: "sealed",
    vehicleSpecific: false,
    outer: {
      widthIn: 23.75,
      heightIn: 15.375,
      depthIn: 6.625,
      widthLabel: "23-3/4 in",
      heightLabel: "15-3/8 in",
      depthLabel: "6-5/8 in including the grille",
    },
    placement: "Sealed loaded PowerWedge. Crutchfield's spec table includes the grille in the depth.",
  },
  {
    productId: "audio-skar-4runner-12",
    inches: 12,
    enclosure: "side-panel",
    vehicleSpecific: true,
    outer: {
      widthIn: 32.75,
      heightIn: 6.46,
      depthIn: 17.875,
      widthLabel: "32.75 in",
      heightLabel: "6.46 in",
      depthLabel: "17.875 in",
    },
    placement:
      "Skar lists this loaded sealed box for the left side of the cargo area in a 2010–2024 4Runner. It is not for a 4Runner with a third row.",
  },
  {
    productId: "audio-skar-ar1x15v",
    inches: 15,
    enclosure: "ported",
    vehicleSpecific: false,
    outer: {
      widthIn: 27,
      heightIn: 19,
      depthIn: 19.5,
      widthLabel: "27.00 in",
      heightLabel: "19.00 in",
      depthLabel: "19.50 in",
    },
    placement: "Empty universal ported box, tuned to 35 Hz on the Skar page. The subwoofer is not included.",
  },
]

export function audioBox(productId: string) {
  return AUDIO_BOXES.find((box) => box.productId === productId) ?? null
}

export function cargoBaysForBody(style: BodyStyle | null | undefined): CargoBay[] {
  if (style === "sedan") return [CARGO_BAYS["sedan-trunk"]]
  if (style === "hatch" || style === "wagon") return [CARGO_BAYS["hatch-cargo"]]
  if (style === "suv") return [CARGO_BAYS["suv-cargo"]]
  if (style === "van") return [CARGO_BAYS["van-cargo"]]
  if (style === "truck") return [CARGO_BAYS["truck-under-seat"], CARGO_BAYS["truck-behind-seat"]]
  return []
}

export function cargoBayById(id: CargoBayId) {
  return CARGO_BAYS[id]
}

/** True when one rotation of the published outer box sits inside the bay. */
export function boxFitsBay(outer: BoxOuter, bay: CargoBay) {
  const dims = [outer.widthIn, outer.heightIn, outer.depthIn]
  const perms: number[][] = []
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      if (j === i) continue
      const k = 3 - i - j
      perms.push([dims[i], dims[j], dims[k]])
    }
  }
  return perms.some(([width, depth, height]) => width <= bay.widthIn && depth <= bay.depthIn && height <= bay.heightIn)
}

export type BayFit = {
  bay: CargoBay
  fits: boolean
}

export type AudioFitStatus = "fits" | "wont" | "listed" | "unknown"

export type AudioFit = {
  status: AudioFitStatus
  estimate: boolean
  bays: BayFit[]
  note: string
}

export function audioFit(box: AudioBox, bays: CargoBay[]): AudioFit {
  if (!box.outer) {
    return {
      status: box.vehicleSpecific ? "listed" : "unknown",
      estimate: false,
      bays: bays.map((bay) => ({ bay, fits: false })),
      note: box.vehicleSpecific
        ? `${box.placement} This row uses the maker's vehicle list, not the cargo estimate.`
        : "This page does not publish outer width, height, and depth, so it is not compared to the cargo estimate.",
    }
  }
  if (!bays.length) {
    return {
      status: "unknown",
      estimate: false,
      bays: [],
      note: "No cargo estimate is selected. Coupes, convertibles, and motorcycles do not have one here. Pick a body style to compare the published box.",
    }
  }
  const checked = bays.map((bay) => ({ bay, fits: boxFitsBay(box.outer as BoxOuter, bay) }))
  const hits = checked.filter((row) => row.fits)
  if (hits.length) {
    return {
      status: "fits",
      estimate: true,
      bays: checked,
      note: `${box.placement} It fits ${hits.map((row) => row.bay.label).join(" and ")}. ${CARGO_ESTIMATE_NOTE}`,
    }
  }
  return {
    status: "wont",
    estimate: true,
    bays: checked,
    note: `${box.placement} It does not fit ${checked.map((row) => row.bay.label).join(" or ")}. ${CARGO_ESTIMATE_NOTE}`,
  }
}

export function boxesForChoice(inches: SubInches, enclosure: EnclosureType, vehicle?: VehicleQuery | null) {
  return AUDIO_BOXES.filter((box) => box.inches === inches && box.enclosure === enclosure).filter((box) => {
    const product = getProduct(box.productId)
    return product ? productMatchesVehicle(product, vehicle) : false
  })
}

export function recommendBoxes(input: {
  inches: SubInches
  enclosure: EnclosureType
  bays: CargoBay[]
  vehicle?: VehicleQuery | null
}) {
  return boxesForChoice(input.inches, input.enclosure, input.vehicle)
    .map((box) => ({ box, fit: audioFit(box, input.bays) }))
    .filter((row) => row.fit.status === "fits" || row.fit.status === "listed")
}
