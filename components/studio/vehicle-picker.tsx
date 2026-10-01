"use client"

import { useEffect, useState, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { bodyStyleFor, sampleFor, type BodyStyle } from "@/lib/vehicles/samples"
import type { PhotoKind } from "@/lib/catalog"

type Make = { id: number; name: string }
type Model = { name: string; vehicleType: string; body: BodyStyle; sample: { src: string; label: string; note: string } | null }
type Trim = { name: string; body: string | null }

export function VehiclePicker({
  kind,
  onUseSample,
  onPicked,
}: {
  kind: PhotoKind
  onUseSample: (src: string, kind: PhotoKind, car: string) => void
  onPicked?: (vehicle: { year: number; make: string; model: string }) => void
}) {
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

  useEffect(() => {
    let cancel = false
    void fetch("/api/vehicles")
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
  }, [])

  useEffect(() => {
    if (!year || !make) {
      setModels([])
      setModel("")
      return
    }
    let cancel = false
    setLoading("models")
    void fetch(`/api/vehicles?year=${year}&make=${encodeURIComponent(make)}`)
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
  }, [year, make])

  useEffect(() => {
    if (!year || !make || !model) {
      setTrims([])
      setTrim("")
      return
    }
    let cancel = false
    void fetch(`/api/vehicles?year=${year}&make=${encodeURIComponent(make)}&model=${encodeURIComponent(model)}`)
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
  }, [year, make, model])

  const selected = models.find((item) => item.name === model)
  const body = bodyStyleFor({
    vehicleType: selected?.vehicleType,
    model,
    trim,
    body: trims.find((item) => item.name === trim)?.body,
  })
  const sample = sampleFor(body, kind)
  const car = [year, make, model, trim].filter(Boolean).join(" ")

  return (
    <div className="grid gap-3 rounded-2xl border p-4">
      <div>
        <p className="font-heading text-xl">Pick a vehicle</p>
        <p className="text-sm text-muted-foreground">Makes and models come from the free NHTSA vPIC list. Trims come from Canadian spec rows when NHTSA has them.</p>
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
        <Select label="Trim" value={trim} onChange={setTrim} disabled={!model}>
          <option value="">{trims.length ? "Trim (optional)" : "No trim list for this model"}</option>
          {trims.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
        </Select>
      </div>
      {model ? (
        sample ? (
          <div className="grid gap-2">
            <Button type="button" onClick={() => { onPicked?.({ year: Number(year), make, model }); onUseSample(sample.src, kind, car) }}>
              Use {sample.label.toLowerCase()}
            </Button>
            <p className="text-xs text-muted-foreground">{sample.note}</p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No stock photo for a {body === "unknown" ? "this" : body} body. Upload a photo of this car.</p>
        )
      ) : null}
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
