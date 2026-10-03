"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { RIDE_COLORS, searchRides, vehicleBaseKey, type RideColor, type RidePick } from "@/lib/vehicles/popular"

const sheetClass = "dark h-[86dvh]! max-h-[86dvh]! gap-0 overflow-hidden border border-white/10 bg-[#0c0d0f]! text-foreground shadow-2xl"

export function PickRide({
  busy,
  onPick,
}: {
  busy: boolean
  onPick: (ride: RidePick) => void
}) {
  const [open, setOpen] = useState(false)
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({})
  useEffect(() => {
    let cancelled = false
    void fetch("/api/vehicle-base/thumbnail")
      .then((response) => response.ok ? response.json() : null)
      .then((body) => {
        if (cancelled || !Array.isArray(body?.thumbnails)) return
        const images: Record<string, string> = {}
        for (const item of body.thumbnails) {
          if (typeof item.key === "string" && typeof item.url === "string" && item.url.startsWith("/api/vehicle-base/thumbnail?key=")) images[item.key] = item.url
        }
        setThumbnails(images)
      })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [])
  const popular = searchRides("")
  return (
    <div data-pick-ride>
      <h2 className="text-sm font-medium">No photo? Pick your ride.</h2>
      <button
        type="button"
        className="mt-2 grid h-12 w-full place-items-center rounded-xl border border-[#C6FF00]/50 bg-[#C6FF00]/10 text-sm font-medium"
        onClick={() => setOpen(true)}
      >
        Pick from list
      </button>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {popular.map((ride) => (
          <RideCard
            key={ride.id}
            ride={ride}
            thumbnail={thumbnails[vehicleBaseKey(ride)] || `/api/vehicle-base/thumbnail?key=${encodeURIComponent(vehicleBaseKey(ride))}`}
            disabled={busy}
            onClick={() => onPick(ride)}
          />
        ))}
      </div>
      <RideSheet open={open} onOpenChange={setOpen} busy={busy} onPick={onPick} thumbnails={thumbnails} />
    </div>
  )
}

function RideSheet({
  thumbnails,
  open,
  onOpenChange,
  busy,
  onPick,
}: {
  thumbnails: Record<string, string>
  open: boolean
  onOpenChange: (open: boolean) => void
  busy: boolean
  onPick: (ride: RidePick) => void
}) {
  const [query, setQuery] = useState("")
  const [selectedId, setSelectedId] = useState("")
  const [year, setYear] = useState("")
  const [color, setColor] = useState<RideColor>("White")
  const [trim, setTrim] = useState("")
  const [trims, setTrims] = useState<string[]>([])
  const [trimsFor, setTrimsFor] = useState("")
  const results = searchRides(query)
  const selected = results.find((ride) => ride.id === selectedId) ?? results[0] ?? null
  const selectionKey = selected ? `${selected.id}|${selected.year}` : ""
  const [syncedKey, setSyncedKey] = useState(selectionKey)
  if (selectionKey !== syncedKey) {
    setSyncedKey(selectionKey)
    if (selected) {
      setYear(String(selected.year))
      setColor(selected.color)
      setTrim("")
    }
  }

  const trimKey = open && selected && selected.vehicleClass !== "motorcycle" ? `${year}|${selected.make}|${selected.model}` : ""
  useEffect(() => {
    if (!trimKey) return
    let cancel = false
    void fetch(`/api/vehicles?year=${year}&make=${encodeURIComponent(selected?.make || "")}&model=${encodeURIComponent(selected?.model || "")}`)
      .then((response) => response.json())
      .then((body) => {
        if (cancel) return
        const names = Array.isArray(body.trims) ? body.trims.map((item: { name?: string }) => item.name).filter((name: unknown): name is string => typeof name === "string" && name.length > 0) : []
        setTrims(names.slice(0, 40))
        setTrimsFor(trimKey)
      })
      .catch(() => {
        if (!cancel) {
          setTrims([])
          setTrimsFor(trimKey)
        }
      })
    return () => {
      cancel = true
    }
  }, [trimKey, selected?.make, selected?.model, year])

  function useSelected() {
    if (!selected) return
    const parsedYear = Number(year)
    onOpenChange(false)
    onPick({
      ...selected,
      year: Number.isInteger(parsedYear) ? parsedYear : selected.year,
      color,
      trim,
    })
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className={sheetClass}>
        <div className="mx-auto mt-2 h-1.5 w-12 shrink-0 rounded-full bg-muted" />
        <SheetHeader className="shrink-0">
          <SheetTitle>Pick your ride</SheetTitle>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#0c0d0f] px-4 pb-4">
          <label className="grid gap-1 text-sm">
            Search year, make, or model
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Civic, F-150, MT-07"
              className="h-11 rounded-lg border bg-background px-3"
            />
          </label>
          {results.length ? (
            <div className="mt-3 grid grid-cols-2 gap-2">
              {results.map((ride) => (
                <RideCard
                  key={`${ride.id}-${ride.year}`}
                  ride={ride}
                  thumbnail={thumbnails[vehicleBaseKey(ride)]}
                  pressed={selected?.id === ride.id}
                  disabled={busy}
                  onClick={() => setSelectedId(ride.id)}
                />
              ))}
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">No matches. Try a make or model.</p>
          )}
          {selected ? (
            <div className="mt-4 grid gap-3">
              <label className="grid gap-1 text-sm">
                Year
                <input
                  inputMode="numeric"
                  value={year}
                  onChange={(event) => setYear(event.target.value.replace(/\D/g, "").slice(0, 4))}
                  className="h-11 rounded-lg border bg-background px-3"
                />
              </label>
              <div>
                <p className="text-sm">Color</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {RIDE_COLORS.map((item) => (
                    <button
                      key={item}
                      type="button"
                      aria-pressed={color === item}
                      className="h-9 rounded-full border px-3 text-sm aria-pressed:border-[#C6FF00] aria-pressed:bg-[#C6FF00]/15"
                      onClick={() => setColor(item)}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>
              {trimKey && trimsFor === trimKey && trims.length ? (
                <label className="grid gap-1 text-sm">
                  Trim (optional)
                  <select className="h-11 rounded-lg border bg-background px-3" value={trim} onChange={(event) => setTrim(event.target.value)}>
                    <option value="">Any trim</option>
                    {trims.map((name) => (
                      <option key={name} value={name}>{name}</option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="shrink-0 border-t bg-[#0c0d0f] p-4">
          <Button type="button" className="h-12 w-full" disabled={!selected || busy} onClick={useSelected}>
            Use this ride
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}

function RideCard({
  thumbnail,
  ride,
  onClick,
  disabled,
  pressed = false,
}: {
  ride: RidePick
  thumbnail?: string
  onClick: () => void
  disabled: boolean
  pressed?: boolean
}) {
  const name = `${ride.make} ${ride.model}`
  const photo = ride.photo || thumbnail
  const [failedPhoto, setFailedPhoto] = useState("")
  const showPhoto = photo && failedPhoto !== photo
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={pressed}
      aria-label={`${ride.year} ${name}`}
      onClick={onClick}
      className="overflow-hidden rounded-2xl border bg-[#0c0d0f] text-left disabled:opacity-60 aria-pressed:border-[#C6FF00]"
    >
      <span className="block aspect-[4/3] overflow-hidden bg-neutral-800">
        {showPhoto ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo} alt={`${name} ${ride.photo ? "sample photo" : "studio image"}`} loading="lazy" onError={() => setFailedPhoto(photo)} className="size-full object-cover" />
          </>
        ) : null}
      </span>
      <span className="block px-2 pt-1.5 text-sm leading-tight font-medium">{name}</span>
      <span className="block truncate px-2 pb-2 text-[11px] text-muted-foreground">
        {ride.year}
        {ride.color ? ` · ${ride.color}` : ""}
        {showPhoto ? ride.credit ? " · Photo" : " · Studio image" : ""}
      </span>
    </button>
  )
}

