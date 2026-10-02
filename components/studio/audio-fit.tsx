"use client"

import { useMemo, useState } from "react"
import {
  CARGO_BAYS,
  CARGO_ESTIMATE_NOTE,
  audioFit,
  boxesForChoice,
  cargoBaysForBody,
  type CargoBayId,
  type EnclosureType,
  type SubInches,
} from "@/lib/audio/fitment"
import { getProduct, type Product, type VehicleQuery } from "@/lib/catalog"
import { bodyStyleFor } from "@/lib/vehicles/samples"
import { InfoTip, PartOptionRow } from "@/components/studio/part-card"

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
  const enclosureLabel = ENCLOSURES.find((item) => item.id === enclosure)?.label.toLowerCase() ?? enclosure

  return (
    <div className="grid shrink-0 gap-3 rounded-2xl border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-medium">Sub and enclosure</p>
        <span className="rounded-full border border-border px-2.5 py-1 text-xs">Cargo: estimate</span>
        <InfoTip label="Cargo estimate" text={CARGO_ESTIMATE_NOTE} />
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
      <div className="flex flex-wrap gap-1">
        <span className="rounded-full border border-border px-2.5 py-1 text-xs">
          {bayChoice === "auto" ? "Body estimate" : "Chosen opening"}
        </span>
        {bays.map((bay) => (
          <span key={bay.id} className="rounded-full border border-border px-2.5 py-1 text-xs">
            {bay.label} {bay.widthIn}×{bay.depthIn}×{bay.heightIn}
          </span>
        ))}
      </div>
      <div className="grid gap-2">
        <p className="text-sm font-medium">Boxes that fit</p>
        {bays.length === 0 ? (
          <p className="text-sm text-muted-foreground">Pick an opening.</p>
        ) : recommended.length ? (
          recommended.map(({ box, item, fit }) => (
            <div key={box.productId} className="grid gap-1">
              <PartOptionRow
                item={item}
                selected={product?.id === item.id}
                extras={[fit.status === "listed" ? "Listed" : "Fits", box.outer ? `${Math.round(box.outer.widthIn)} in wide` : "Size unpublished"]}
                infoExtra={[fit.note, box.outer ? `${box.outer.widthLabel} wide, ${box.outer.heightLabel} high, ${box.outer.depthLabel} deep.` : "Outer size is not published."].join(" ")}
                onSelect={() => onProduct(item)}
              />
              {item.sourceUrl ? (
                <a className="inline-flex min-h-11 items-center text-sm underline" href={item.sourceUrl} target="_blank" rel="noreferrer">
                  {item.brand} page
                </a>
              ) : null}
            </div>
          ))
        ) : (
          <p className="text-sm text-muted-foreground">No {inches} in {enclosureLabel} box fits.</p>
        )}
      </div>
      {bays.length > 0 && missed.length > 0 ? (
        <div className="grid gap-2">
          <p className="text-sm font-medium">Won&apos;t fit</p>
          {missed.map((row) => (
            <PartOptionRow
              key={row.box.productId}
              item={row.item}
              extras={["Won't fit"]}
              infoExtra={row.fit.note}
              onSelect={() => onProduct(row.item)}
            />
          ))}
        </div>
      ) : null}
    </div>
  )
}
