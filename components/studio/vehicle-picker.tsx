"use client"

import { useEffect, useId, useReducer, useState, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { bodyStyleFor, sampleFor, type BodyStyle } from "@/lib/vehicles/samples"
import { catalogFailureMessage } from "@/lib/vehicles/brand-catalog"
import { catalogReady, missingSampleCopy, parseVehicleYear, pickerReducer, trimMenuLabel, type PickerFields } from "@/lib/vehicles/picker-state"
import type { PhotoKind, VehicleClass } from "@/lib/catalog"
import { vehicleAnalyticsType } from "@/lib/analytics-events"
import { trackClient } from "@/lib/track-client"

type Make = { id: number; name: string }
type Model = { name: string; vehicleType: string; body: BodyStyle; years?: number[]; sample: { src: string; label: string; note: string } | null }
type Trim = { name: string; body: string | null }

export type PickedVehicle = {
  year: number | null
  make: string
  model: string
  trim?: string
  body?: string
  class: VehicleClass
  listed: boolean
}

export function VehiclePicker({
  kind,
  onUseSample,
  onPicked,
  onUnlisted,
  seed = null,
}: {
  kind: PhotoKind
  onUseSample: (src: string, kind: PhotoKind, car: string) => void
  onPicked?: (vehicle: PickedVehicle) => void
  onUnlisted?: (vehicle: PickedVehicle, file: File) => void
  seed?: { year?: number | null; make?: string; model?: string; trim?: string; class?: VehicleClass } | null
}) {
  const [vehicleClass, setVehicleClass] = useState<VehicleClass>("car")
  const [years, setYears] = useState<number[]>([])
  const [popular, setPopular] = useState<Make[]>([])
  const [makes, setMakes] = useState<Make[]>([])
  const [models, setModels] = useState<Model[]>([])
  const [trims, setTrims] = useState<Trim[]>([])
  const [picker, dispatch] = useReducer(pickerReducer, { year: "", make: "", model: "", trim: "", trimsLoading: false })
  const { year, make, model, trim } = picker
  const [error, setError] = useState("")
  const [loading, setLoading] = useState("makes")
  const [unlisted, setUnlisted] = useState(false)
  const [freeYear, setFreeYear] = useState("")
  const [freeMake, setFreeMake] = useState("")
  const [freeModel, setFreeModel] = useState("")
  const [freeFile, setFreeFile] = useState<File | null>(null)
  const [freeError, setFreeError] = useState("")
  const [vin, setVin] = useState("")
  const [vinNote, setVinNote] = useState("")
  const [vinBusy, setVinBusy] = useState(false)
  const [vinMake, setVinMake] = useState<Make | null>(null)
  const [vinModel, setVinModel] = useState<Model | null>(null)
  const [vinTrim, setVinTrim] = useState<Trim | null>(null)
  const seedKey = seed ? `${seed.class || ""}|${seed.year || ""}|${seed.make || ""}|${seed.model || ""}|${seed.trim || ""}` : ""

  useEffect(() => {
    if (!seed?.make && !seed?.model) return
    if (seed.class) setVehicleClass(seed.class)
    dispatch({
      type: "decoded",
      year: seed.year ? String(seed.year) : "",
      make: seed.make || "",
      model: seed.model || "",
      trim: seed.trim || "",
    })
  }, [seedKey])

  const brandFirst = vehicleClass === "car"
  const [loadedClass, setLoadedClass] = useState(vehicleClass)
  if (vehicleClass !== loadedClass) {
    setLoadedClass(vehicleClass)
    setLoading("makes")
    setError("")
  }

  useEffect(() => {
    let cancel = false
    const url = brandFirst ? "/api/vehicles?order=brand" : `/api/vehicles?class=${vehicleClass}`
    void fetch(url)
      .then((response) => response.json())
      .then((body) => {
        if (cancel) return
        if (body.error) throw new Error(body.error.message)
        setYears(brandFirst ? [] : body.years)
        setPopular(body.popular ?? [])
        setMakes(body.makes)
        setLoading("")
      })
      .catch(() => {
        if (!cancel) {
          setError(catalogFailureMessage())
          setUnlisted(true)
        }
        setLoading("")
      })
    return () => {
      cancel = true
    }
  }, [vehicleClass, brandFirst])

  const modelKey = brandFirst ? (make ? `brand|${make}` : "") : year && make ? `${vehicleClass}|${year}|${make}` : ""
  const [loadedModelKey, setLoadedModelKey] = useState(modelKey)
  if (modelKey !== loadedModelKey) {
    setLoadedModelKey(modelKey)
    setModels([])
    setLoading(modelKey ? "models" : "")
  }

  useEffect(() => {
    if (!modelKey) return
    let cancel = false
    const url = brandFirst
      ? `/api/vehicles?order=brand&make=${encodeURIComponent(make)}`
      : `/api/vehicles?class=${vehicleClass}&year=${year}&make=${encodeURIComponent(make)}`
    void fetch(url)
      .then((response) => response.json())
      .then((body) => {
        if (cancel) return
        if (body.error) throw new Error(body.error.message)
        setModels(body.models)
        setLoading("")
      })
      .catch(() => {
        if (!cancel) {
          setError(catalogFailureMessage())
          setUnlisted(true)
        }
        setLoading("")
      })
    return () => {
      cancel = true
    }
  }, [modelKey, vehicleClass, year, make, brandFirst])

  const trimKey = year && make && model && vehicleClass !== "motorcycle" ? `${vehicleClass}|${year}|${make}|${model}` : ""
  const [loadedTrimKey, setLoadedTrimKey] = useState(trimKey)
  if (trimKey !== loadedTrimKey) {
    setLoadedTrimKey(trimKey)
    setTrims([])
    if (!trimKey) dispatch({ type: "trims-ready" })
  }

  useEffect(() => {
    if (!trimKey) return
    let cancel = false
    void fetch(`/api/vehicles?class=${vehicleClass}&year=${year}&make=${encodeURIComponent(make)}&model=${encodeURIComponent(model)}`)
      .then((response) => response.json())
      .then((body) => {
        if (cancel) return
        setTrims(body.error ? [] : (body.trims ?? []))
        dispatch({ type: "trims-ready" })
      })
      .catch(() => {
        if (!cancel) {
          setTrims([])
          dispatch({ type: "trims-ready" })
        }
      })
    return () => {
      cancel = true
    }
  }, [trimKey, vehicleClass, year, make, model])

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

  function bodyFor(next: PickerFields) {
    return bodyStyleFor({
      vehicleType: models.find((item) => item.name === next.model)?.vehicleType ?? vinModel?.vehicleType ?? (vehicleClass === "motorcycle" ? "motorcycle" : undefined),
      model: next.model,
      trim: next.trim,
      body: trims.find((item) => item.name === next.trim)?.body ?? (vinTrim?.name === next.trim ? vinTrim.body : undefined),
    })
  }

  function publish(next: PickerFields) {
    const vehicle = {
      year: parseVehicleYear(next.year),
      make: next.make,
      model: next.model,
      trim: next.trim,
      body: bodyFor(next),
      class: vehicleClass,
      listed: true as const,
    }
    if (catalogReady(next)) trackVehicle(vehicle)
    onPicked?.(vehicle)
  }

  async function fillFromVin() {
    setVinBusy(true)
    setVinNote("")
    try {
      const response = await fetch(`/api/vehicles?vin=${encodeURIComponent(vin.trim())}`)
      const body = await response.json()
      if (!response.ok || body.error) {
        setVinNote(body.error?.message || "That VIN did not decode.")
        return
      }
      const decoded = body.vehicle as { year: number; make: string; model: string; trim: string | null; body: string | null }
      const next = pickerReducer(picker, {
        type: "decoded",
        year: String(decoded.year),
        make: decoded.make,
        model: decoded.model,
        trim: decoded.trim || "",
      })
      setVehicleClass("car")
      setVinMake({ id: -1, name: decoded.make })
      setVinModel({
        name: decoded.model,
        vehicleType: decoded.body === "truck" ? "truck" : "passenger car",
        body: (decoded.body || "unknown") as Model["body"],
        sample: null,
      })
      setVinTrim(decoded.trim ? { name: decoded.trim, body: decoded.body } : null)
      dispatch({ type: "decoded", year: next.year, make: next.make, model: next.model, trim: next.trim })
      const picked: PickedVehicle = {
        year: decoded.year,
        make: decoded.make,
        model: decoded.model,
        trim: decoded.trim || "",
        body: decoded.body || bodyStyleFor({ model: decoded.model, body: decoded.body }),
        class: "car",
        listed: true,
      }
      trackVehicle(picked)
      onPicked?.(picked)
      setVinNote(`Filled in ${[decoded.year, decoded.make, decoded.model, decoded.trim].filter(Boolean).join(" ")}.`)
    } catch {
      setVinNote("The VIN lookup is not available right now. You can still pick the year, make, and model.")
    } finally {
      setVinBusy(false)
    }
  }

  function pickListed() {
    if (sample) onUseSample(sample.src, kind === "interior" && vehicleClass === "motorcycle" ? "exterior" : kind, car)
  }

  return (
    <div className="grid gap-3 rounded-2xl border p-4">
      <div>
        <p className="font-heading text-xl">Pick a vehicle</p>
        <p className="text-sm text-muted-foreground">
          {brandFirst
            ? "Pick a brand, then a model, then a year. Cars and trucks come from the NHTSA list."
            : "Pick a year, make, and model. Motorcycles stay on the year list."}
        </p>
      </div>
      <div className="flex gap-2" role="group" aria-label="Vehicle type">
        <button
          type="button"
          aria-pressed={vehicleClass === "car"}
          className="min-h-11 flex-1 rounded-full border px-3 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          onClick={() => {
            setVehicleClass("car")
            dispatch({ type: "reset" })
            onPicked?.({ year: null, make: "", model: "", class: "car", listed: true })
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
            dispatch({ type: "reset" })
            onPicked?.({ year: null, make: "", model: "", class: "motorcycle", listed: true })
          }}
        >
          Motorcycle
        </button>
      </div>
      {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
      <div className="grid gap-2 sm:grid-cols-2">
        {brandFirst ? (
          <Select
            label="Brand"
            value={make}
            onChange={(value) => {
              const next = pickerReducer(picker, { type: "brand", make: value })
              dispatch({ type: "brand", make: value })
              setYears([])
              publish(next)
            }}
            disabled={loading === "makes" || !makes.length && !popular.length}
          >
            <option value="">{loading === "makes" ? "Loading…" : "Select"}</option>
            {vinMake && vinMake.name === make && !popular.some((item) => item.name === vinMake.name) && !makes.some((item) => item.name === vinMake.name) ? (
              <option value={vinMake.name}>{vinMake.name}</option>
            ) : null}
            {popular.length ? (
              <optgroup label="Popular">
                {popular.map((item) => <option key={`popular-${item.id}`} value={item.name}>{item.name}</option>)}
              </optgroup>
            ) : null}
            <optgroup label="All brands">
              {makes.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}
            </optgroup>
          </Select>
        ) : (
          <Select
            label="Year"
            value={year}
            onChange={(value) => {
              const next = pickerReducer(picker, { type: "year", year: value })
              dispatch({ type: "year", year: value })
              publish(next)
            }}
            disabled={!years.length}
          >
            <option value="">{loading === "makes" ? "Loading…" : "Select"}</option>
            {year && !years.includes(Number(year)) ? <option value={year}>{year}</option> : null}
            {years.map((item) => <option key={item} value={item}>{item}</option>)}
          </Select>
        )}
        {brandFirst ? null : (
        <Select
          label="Make"
          value={make}
          onChange={(value) => {
            const next = pickerReducer(picker, { type: "make", make: value })
            dispatch({ type: "make", make: value })
            publish(next)
          }}
          disabled={!year}
        >
          <option value="">Select</option>
          {vinMake && vinMake.name === make && !popular.some((item) => item.name === vinMake.name) && !makes.some((item) => item.name === vinMake.name) ? (
            <option value={vinMake.name}>{vinMake.name}</option>
          ) : null}
          {popular.length ? (
            <optgroup label="Popular">
              {popular.map((item) => <option key={`popular-${item.id}`} value={item.name}>{item.name}</option>)}
            </optgroup>
          ) : null}
          <optgroup label="All makes">
            {makes.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}
          </optgroup>
        </Select>
        )}
        <Select
          label="Model"
          value={model}
          onChange={(value) => {
            const next = pickerReducer(picker, brandFirst ? { type: "brand-model", model: value } : { type: "model", model: value })
            dispatch(brandFirst ? { type: "brand-model", model: value } : { type: "model", model: value })
            setTrims([])
            if (brandFirst) setYears(models.find((item) => item.name === value)?.years ?? [])
            publish(next)
          }}
          disabled={!make || loading === "models" || (brandFirst ? false : !year)}
        >
          <option value="">{loading === "models" ? "Loading models…" : "Select"}</option>
          {vinModel && vinModel.name === model && !models.some((item) => item.name === vinModel.name) ? (
            <option value={vinModel.name}>{vinModel.name}</option>
          ) : null}
          {models.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
        </Select>
        {brandFirst ? (
          <Select
            label="Year"
            value={year}
            onChange={(value) => {
              const next = pickerReducer(picker, { type: "brand-year", year: value })
              dispatch({ type: "brand-year", year: value })
              publish(next)
            }}
            disabled={!model}
          >
            <option value="">{model ? "Select" : "Select a model first"}</option>
            {year && !years.includes(Number(year)) ? <option value={year}>{year}</option> : null}
            {years.map((item) => <option key={item} value={item}>{item}</option>)}
          </Select>
        ) : null}
        {vehicleClass === "car" ? (
          <Select
            label="Trim"
            value={trim}
            onChange={(value) => {
              const next = pickerReducer(picker, { type: "trim", trim: value })
              dispatch({ type: "trim", trim: value })
              publish(next)
            }}
            disabled={!model || !year}
          >
            <option value="">{trimMenuLabel({ loading: picker.trimsLoading, count: trims.length })}</option>
            {vinTrim && vinTrim.name === trim && !trims.some((item) => item.name === vinTrim.name) ? (
              <option value={vinTrim.name}>{vinTrim.name}</option>
            ) : null}
            {trims.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
          </Select>
        ) : null}
      </div>
      {model ? (
        sample ? (
          <div className="grid gap-2">
            <Button type="button" onClick={pickListed}>
              Use {sample.label.toLowerCase()}
            </Button>
            <p className="text-xs text-muted-foreground">{sample.note}</p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {vehicleClass === "motorcycle" && kind === "interior"
              ? "No sample photo for a motorcycle cabin. Upload a photo of this motorcycle."
              : missingSampleCopy(body)}
          </p>
        )
      ) : null}
      <form
        className="grid gap-2 border-t pt-3"
        onSubmit={(event) => {
          event.preventDefault()
          void fillFromVin()
        }}
      >
        <label className="grid gap-1 text-sm" htmlFor="vehicle-vin">
          VIN (optional)
          <input
            id="vehicle-vin"
            className="h-11 w-full min-w-0 rounded-lg border bg-background px-3 uppercase"
            value={vin}
            maxLength={17}
            autoComplete="off"
            spellCheck={false}
            placeholder="17 characters"
            onChange={(event) => setVin(event.target.value.toUpperCase())}
          />
        </label>
        <button type="submit" className="min-h-11 rounded-full border px-3 text-sm" disabled={vinBusy || vin.trim().length !== 17}>
          {vinBusy ? "Looking up the VIN…" : "Fill year, make, and model"}
        </button>
        <p className="text-xs text-muted-foreground">
          Optional. A VIN can fill in the year, make, model, and trim. You can also pick them yourself.
        </p>
        {vinNote ? <p className="text-sm" role="status">{vinNote}</p> : null}
      </form>
      <div className="border-t pt-3">
        <button type="button" className="text-sm underline" onClick={() => setUnlisted((open) => !open)}>
          My vehicle is not listed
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
              const next = {
                year: parseVehicleYear(freeYear),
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
              Type the year, make, and model, then add a photo. We render that photo. Fitment notes stay off until this vehicle is on the list.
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
  const id = useId()
  return (
    <div className="grid min-w-0 gap-1 text-sm">
      <label htmlFor={id}>{label}</label>
      <select id={id} className="h-11 w-full min-w-0 rounded-lg border bg-background px-3" value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
        {children}
      </select>
    </div>
  )
}
