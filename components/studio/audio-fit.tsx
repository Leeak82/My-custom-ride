"use client"

import { useMemo, useState } from "react"
import {
  CARGO_BAYS,
  CARGO_ESTIMATE_NOTE,
  audioBox,
  audioFit,
  boxesForChoice,
  cargoBaysForBody,
  type CargoBayId,
  type EnclosureType,
  type SubInches,
} from "@/lib/audio/fitment"
import { getProduct, productTitle, type Product, type VehicleQuery } from "@/lib/catalog"
import { bodyStyleFor } from "@/lib/vehicles/samples"
import { cn } from "@/lib/utils"

const SIZES: SubInches[] = [8, 10, 12, 15]
const ENCLOSURES: { id: EnclosureType; label: string }[] = [
  { id: "sealed", label: "Sealed" },
  { id: "ported", label: "Ported" },
  { id: "under-seat", label: "Under-seat or behind-seat" },
  { id: "side-panel", label: "Side panel" },
]

const BAY_CHOICES: { id: CargoBayId | "auto"; label: string }[] = [
  { id: "auto", label: "From the body style" },
  { id: "sedan-trunk", label: "Sedan trunk" },
  { id: "hatch-cargo", label: "Hatch cargo" },
  { id: "suv-cargo", label: "SUV cargo" },
  { id: "truck-under-seat", label: "Truck, under the seat" },
  { id: "truck-behind-seat", label: "Truck, behind the seat" },
  { id: "van-cargo", label: "Van cargo" },
]

export function AudioFitPanel({
  vehicle,
  product,
  onProduct,
}: {
  vehicle?: VehicleQuery | null
  product: Product | null
  onProduct: (product: Product) => void
}) {
  const [inches, setInches] = useState<SubInches>(12)
  const [enclosure, setEnclosure] = useState<EnclosureType>("ported")
  const [bayChoice, setBayChoice] = useState<CargoBayId | "auto">("auto")
  const style = bodyStyleFor({
    model: vehicle?.model,
    vehicleType: vehicle?.class === "motorcycle" ? "motorcycle" : null,
  })
  const bays = useMemo(() => (bayChoice === "auto" ? cargoBaysForBody(style) : [CARGO_BAYS[bayChoice]]), [bayChoice, style])
  const rows = useMemo(
    () =>
      boxesForChoice(inches, enclosure, vehicle).flatMap((box) => {
        const item = getProduct(box.productId)
        return item ? [{ box, item, fit: audioFit(box, bays) }] : []
      }),
    [inches, enclosure, vehicle, bays],
  )
  const recommended = rows.filter((row) => row.fit.status === "fits" || row.fit.status === "listed")
  const missed = rows.filter((row) => row.fit.status === "wont")
  const selected = product ? audioBox(product.id) : null
  const selectedFit = selected ? audioFit(selected, bays) : null
  const enclosureLabel = ENCLOSURES.find((item) => item.id === enclosure)?.label.toLowerCase() ?? enclosure

  return (
    <div className="grid shrink-0 gap-3 rounded-2xl border p-3">
      <div>
        <p className="font-medium">Sub and enclosure</p>
        <p className="text-xs text-muted-foreground">{CARGO_ESTIMATE_NOTE}</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">
          Sub size
          <select
            aria-label="Sub size"
            className="h-11 w-full min-w-0 rounded-lg border bg-background px-3"
            value={inches}
            onChange={(event) => setInches(Number(event.target.value) as SubInches)}
          >
            {SIZES.map((size) => (
              <option key={size} value={size}>
                {size} inch
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          Enclosure
          <select
            aria-label="Enclosure"
            className="h-11 w-full min-w-0 rounded-lg border bg-background px-3"
            value={enclosure}
            onChange={(event) => setEnclosure(event.target.value as EnclosureType)}
          >
            {ENCLOSURES.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="grid gap-1 text-sm">
        Cargo opening to check
        <select
          aria-label="Cargo opening"
          className="h-11 w-full min-w-0 rounded-lg border bg-background px-3"
          value={bayChoice}
          onChange={(event) => setBayChoice(event.target.value as CargoBayId | "auto")}
        >
          {BAY_CHOICES.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <p className="text-xs text-muted-foreground">
        {bayChoice === "auto"
          ? style === "sedan" || style === "hatch" || style === "wagon" || style === "suv" || style === "van" || style === "truck"
            ? `Using the ${style} estimate from the model name.`
            : "We don't have a cargo size for this body. Pick a trunk or cab opening above."
          : "You picked this opening. The numbers below are still estimates."}
      </p>
      {bays.map((bay) => (
        <p key={bay.id} className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{bay.label}.</span> {bay.widthIn} in wide, {bay.depthIn} in deep,{" "}
          {bay.heightIn} in high. Estimate.
        </p>
      ))}
      {selected && selectedFit ? (
        <p className={`text-sm ${selectedFit.status === "wont" ? "text-destructive" : "text-primary"}`}>{selectedFit.note}</p>
      ) : null}
      <div className="grid gap-2">
        <p className="text-sm font-medium">Boxes that fit</p>
        {bays.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Pick a cargo opening to compare published boxes. Nothing is marked as a fit until then.
          </p>
        ) : recommended.length ? (
          recommended.map(({ box, item, fit }) => (
            <div
              key={box.productId}
              className={cn("rounded-xl border p-3", product?.id === item.id ? "border-primary" : "border-border")}
            >
              <button type="button" className="block w-full text-left" onClick={() => onProduct(item)}>
                <span className="block font-medium">{productTitle(item)}</span>
                <span className="mt-1 block text-xs text-muted-foreground">{fit.note}</span>
                {box.outer ? (
                  <span className="mt-1 block text-xs text-muted-foreground">
                    Published box: {box.outer.widthLabel} wide, {box.outer.heightLabel} high, {box.outer.depthLabel} deep.
                  </span>
                ) : (
                  <span className="mt-1 block text-xs text-muted-foreground">Outer size is not published on the product page.</span>
                )}
              </button>
              {item.priceNote ? <p className="mt-1 text-xs text-muted-foreground">{item.priceNote}</p> : null}
              {item.sourceUrl ? (
                <a className="mt-2 inline-block text-sm underline" href={item.sourceUrl} target="_blank" rel="noreferrer">
                  {item.brand} page
                </a>
              ) : null}
            </div>
          ))
        ) : (
          <p className="text-sm text-muted-foreground">
            No {inches} inch {enclosureLabel} box in the catalog fits this opening.
          </p>
        )}
      </div>
      {bays.length > 0 && missed.length > 0 ? (
        <div className="grid gap-1">
          <p className="text-sm font-medium">Same size, does not fit this estimate</p>
          {missed.map((row) => (
            <p key={row.box.productId} className="text-xs text-muted-foreground">
              {productTitle(row.item)}. {row.fit.note}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  )
}
