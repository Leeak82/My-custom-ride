"use client"

import { useEffect, useState, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { bodyStyleFor, sampleFor, type BodyStyle } from "@/lib/vehicles/samples"
import type { PhotoKind, VehicleClass } from "@/lib/catalog"
import { vehicleAnalyticsType } from "@/lib/analytics-events"
import { trackClient } from "@/lib/track-client"

type Make = { id: number; name: string }
type Model = { name: string; vehicleType: string; body: BodyStyle; sample: { src: string; label: string; note: string } | null }
type Trim = { name: string; body: string | null }

export type PickedVehicle = {
  year: number | null
  make: string
  model: string
  class: VehicleClass
  listed: boolean
}

export function VehiclePicker({
  kind,
  onUseSample,
  onPicked,
  onUnlisted,
}: {
  kind: PhotoKind
  onUseSample: (src: string, kind: PhotoKind, car: string) => void
  onPicked?: (vehicle: PickedVehicle) => void
  onUnlisted?: (vehicle: PickedVehicle, file: File) => void
}) {
  const [vehicleClass, setVehicleClass] = useState<VehicleClass>("car")
  const [years, setYears] = useState<number[]>([])
  const [makes, setMakes] = useState<Make[]>([])
  const [models, setModels] = useState<Model[]>([])
  const [trims, setTrims] = useState<Trim[]>([])
  const [year, setYear] = useState("")
  const [make, setMake] = useState("")
  const [model, setModel] = useState("")
  const [trim, setTrim] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState("makes")
  const [unlisted, setUnlisted] = useState(false)
  const [freeYear, setFreeYear] = useState("")
  const [freeMake, setFreeMake] = useState("")
  const [freeModel, setFreeModel] = useState("")
  const [freeFile, setFreeFile] = useState<File | null>(null)
  const [freeError, setFreeError] = useState("")

  useEffect(() => {
    let cancel = false
    setLoading("makes")
    setError("")
    void fetch(`/api/vehicles?class=${vehicleClass}`)
      .then((response) => response.json())
      .then((body) => {
        if (cancel) return
        if (body.error) throw new Error(body.error.message)
        setYears(body.years)
        setMakes(body.makes)
        setLoading("")
      })
      .catch((caught) => {
        if (!cancel) setError(caught instanceof Error ? caught.message : "Could not load makes.")
        setLoading("")
      })
    return () => {
      cancel = true
    }
  }, [vehicleClass])

  useEffect(() => {
    if (!year || !make) {
      setModels([])
      setModel("")
      return
    }
    let cancel = false
    setLoading("models")
    void fetch(`/api/vehicles?class=${vehicleClass}&year=${year}&make=${encodeURIComponent(make)}`)
      .then((response) => response.json())
      .then((body) => {
        if (cancel) return
        if (body.error) throw new Error(body.error.message)
        setModels(body.models)
        setLoading("")
      })
      .catch((caught) => {
        if (!cancel) setError(caught instanceof Error ? caught.message : "Could not load models.")
        setLoading("")
      })
    return () => {
      cancel = true
    }
  }, [year, make, vehicleClass])

  useEffect(() => {
    if (!year || !make || !model || vehicleClass === "motorcycle") {
      setTrims([])
      setTrim("")
      return
    }
    let cancel = false
    void fetch(`/api/vehicles?class=${vehicleClass}&year=${year}&make=${encodeURIComponent(make)}&model=${encodeURIComponent(model)}`)
      .then((response) => response.json())
      .then((body) => {
        if (!cancel && !body.error) setTrims(body.trims)
      })
      .catch(() => {
        if (!cancel) setTrims([])
      })
    return () => {
      cancel = true
    }
  }, [year, make, model, vehicleClass])

  const selected = models.find((item) => item.name === model)
  const body = bodyStyleFor({
    vehicleType: selected?.vehicleType ?? (vehicleClass === "motorcycle" ? "motorcycle" : undefined),
    model,
    trim,
    body: trims.find((item) => item.name === trim)?.body,
  })
  const sample = sampleFor(body, kind, model) ?? selected?.sample
  const car = [year, make, model, trim].filter(Boolean).join(" ")

  function trackVehicle(next: { year: number | null; make: string; model: string }) {
    trackClient("vehicle_selected", {
      make: next.make,
      model: next.model,
      ...(next.year ? { year: next.year } : {}),
      type: vehicleAnalyticsType({ className: vehicleClass, body }),
    })
  }

  function pickListed() {
    const next = { year: Number(year), make, model, class: vehicleClass, listed: true }
    trackVehicle(next)
    onPicked?.(next)
    if (sample) onUseSample(sample.src, kind === "interior" && vehicleClass === "motorcycle" ? "exterior" : kind, car)
  }

  return (
    <div className="grid gap-3 rounded-2xl border p-4">
      <div>
        <p className="font-heading text-xl">Pick a vehicle</p>
        <p className="text-sm text-muted-foreground">
          Makes and models come from the free NHTSA vPIC list. Motorcycle uses vehicleType=motorcycle. Trims come from Canadian spec rows when NHTSA has them for a car or truck.
        </p>
      </div>
      <div className="flex gap-2" role="group" aria-label="Vehicle type">
        <button
          type="button"
          aria-pressed={vehicleClass === "car"}
          className="min-h-11 flex-1 rounded-full border px-3 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          onClick={() => {
            setVehicleClass("car")
            setMake("")
            setModel("")
            setYear("")
          }}
        >
          Car / Truck
        </button>
        <button
          type="button"
          aria-pressed={vehicleClass === "motorcycle"}
          className="min-h-11 flex-1 rounded-full border px-3 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          onClick={() => {
            setVehicleClass("motorcycle")
            setMake("")
            setModel("")
            setYear("")
          }}
        >
          Motorcycle
        </button>
      </div>
      {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
      <div className="grid gap-2 sm:grid-cols-2">
        <Select label="Year" value={year} onChange={(value) => { setYear(value); setMake(""); setModel("") }} disabled={!years.length}>
          <option value="">{loading === "makes" ? "Loading…" : "Year"}</option>
          {years.map((item) => <option key={item} value={item}>{item}</option>)}
        </Select>
        <Select label="Make" value={make} onChange={(value) => { setMake(value); setModel("") }} disabled={!year}>
          <option value="">Make</option>
          {makes.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}
        </Select>
        <Select label="Model" value={model} onChange={setModel} disabled={!make || loading === "models"}>
          <option value="">{loading === "models" ? "Loading models…" : "Model"}</option>
          {models.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
        </Select>
        {vehicleClass === "car" ? (
          <Select label="Trim" value={trim} onChange={setTrim} disabled={!model}>
            <option value="">{trims.length ? "Trim (optional)" : "No trim list for this model"}</option>
            {trims.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
          </Select>
        ) : null}
      </div>
      {model ? (
        sample && kind === "exterior" ? (
          <div className="grid gap-2">
            <Button type="button" onClick={pickListed}>
              Use {sample.label.toLowerCase()}
            </Button>
            <p className="text-xs text-muted-foreground">{sample.note}</p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {vehicleClass === "motorcycle"
              ? "No stand-in photo for a cabin. Upload a photo of this motorcycle."
              : `No stock photo for a ${body === "unknown" ? "this" : body} body. Upload a photo of this car.`}
          </p>
        )
      ) : null}
      <div className="border-t pt-3">
        <button type="button" className="text-sm underline" onClick={() => setUnlisted((open) => !open)}>
          My vehicle isn't listed
        </button>
        {unlisted ? (
          <form
            className="mt-3 grid gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              if (!freeMake.trim() || !freeModel.trim()) {
                setFreeError("Enter a make and a model.")
                return
              }
              if (!freeFile) {
                setFreeError("Add a photo to continue.")
                return
              }
              const parsedYear = Number(freeYear)
              const next = {
                year: Number.isFinite(parsedYear) && parsedYear > 1900 ? parsedYear : null,
                make: freeMake.trim(),
                model: freeModel.trim(),
                class: vehicleClass,
                listed: false,
              }
              setFreeError("")
              trackVehicle(next)
              onUnlisted?.(next, freeFile)
            }}
          >
            <p className="text-sm text-muted-foreground">
              Type the year, make, and model, then add a photo. The render still uses that photo and the same plan. Fitment badges and parts sold for one model stay hidden, because this vehicle was not chosen from NHTSA.
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
              <label className="grid gap-1 text-sm">
                Year
                <input className="h-11 rounded-lg border bg-background px-3" value={freeYear} onChange={(event) => setFreeYear(event.target.value)} inputMode="numeric" />
              </label>
              <label className="grid gap-1 text-sm">
                Make
                <input className="h-11 rounded-lg border bg-background px-3" value={freeMake} onChange={(event) => setFreeMake(event.target.value)} required />
              </label>
              <label className="grid gap-1 text-sm">
                Model
                <input className="h-11 rounded-lg border bg-background px-3" value={freeModel} onChange={(event) => setFreeModel(event.target.value)} required />
              </label>
            </div>
            <label className="grid gap-1 text-sm">
              Photo
              <input
                className="text-sm"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                onChange={(event) => setFreeFile(event.target.files?.[0] ?? null)}
              />
            </label>
            {freeError ? <p className="text-sm text-destructive" role="alert">{freeError}</p> : null}
            <Button type="submit">Use this photo</Button>
          </form>
        ) : null}
      </div>
    </div>
  )
}

function Select({
  label,
  value,
  onChange,
  disabled,
  children,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <label className="grid gap-1 text-sm">
      {label}
      <select className="h-11 rounded-lg border bg-background px-3" value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
        {children}
      </select>
    </label>
  )
}
