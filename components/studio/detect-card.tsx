"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import type { PhotoDetection } from "@/lib/vision/detect"

export function DetectCard({
  detection,
  onConfirm,
}: {
  detection: PhotoDetection
  onConfirm: (value: { kind: "exterior" | "interior"; make: string; model: string; year: string; angle: PhotoDetection["angle"]; headOn: boolean }) => void
}) {
  const [kind, setKind] = useState(detection.kind)
  const [make, setMake] = useState(detection.make ?? "")
  const [model, setModel] = useState(detection.model ?? "")
  const [year, setYear] = useState(detection.year ? String(detection.year) : "")

  return (
    <form
      className="grid gap-3 rounded-2xl border p-4"
      onSubmit={(event) => {
        event.preventDefault()
        onConfirm({ kind, make: make.trim(), model: model.trim(), year: year.trim(), angle: detection.angle, headOn: detection.headOn || detection.angle === "front" })
      }}
    >
      <div>
        <p className="font-heading text-xl">Confirm this photo</p>
        <p className="text-sm text-muted-foreground">{detection.note}</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">
          Photo
          <select className="h-11 rounded-lg border bg-background px-3" value={kind} onChange={(event) => setKind(event.target.value as "exterior" | "interior")}>
            <option value="exterior">Exterior</option>
            <option value="interior">Interior</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          Angle
          <input className="h-11 rounded-lg border bg-muted px-3" value={detection.angle} readOnly />
        </label>
        <label className="grid gap-1 text-sm">
          Year
          <input className="h-11 rounded-lg border bg-background px-3" value={year} onChange={(event) => setYear(event.target.value)} inputMode="numeric" />
        </label>
        <label className="grid gap-1 text-sm">
          Make
          <input className="h-11 rounded-lg border bg-background px-3" value={make} onChange={(event) => setMake(event.target.value)} />
        </label>
        <label className="grid gap-1 text-sm sm:col-span-2">
          Model
          <input className="h-11 rounded-lg border bg-background px-3" value={model} onChange={(event) => setModel(event.target.value)} />
        </label>
      </div>
      <Button type="submit">Use this vehicle</Button>
    </form>
  )
}
