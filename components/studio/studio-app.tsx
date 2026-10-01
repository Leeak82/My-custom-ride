"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import type { CSSProperties } from "react"
import { audienceOf, kindOf, normalizeOptions, productTitle, type CategoryId, type PhotoKind, type Product, type RenderOptions, type VehicleQuery } from "@/lib/catalog"
import type { CreditSnapshot, RenderDTO } from "@/lib/dto"
import { BRAND_TAGLINE } from "@/lib/brand"
import { Wordmark } from "@/components/brand/wordmark"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { BeforeAfter } from "@/components/studio/before-after"
import { GetThisLook } from "@/components/studio/get-this-look"
import { prepareUpload } from "@/components/studio/prepare-image"
import { ProductBrowser } from "@/components/studio/product-browser"
import { VehiclePicker, type PickedVehicle } from "@/components/studio/vehicle-picker"
import { trackClient } from "@/lib/track-client"
import { ShopPanel } from "@/components/studio/shop-panel"
import type { PhotoDetection } from "@/lib/vision/detect"
import { parseVehicleYear } from "@/lib/vehicles/picker-state"
import { compareSource, sliderIdentity } from "@/lib/studio-layout"
import type { FitmentSpec } from "@/lib/fitment/types"
import { modGroups, type ModGroup } from "@/lib/mod-offers"
import {
  confidenceLabel,
  enterReason,
  prefillFromDetection,
  primaryAction,
  STUDIO_STEPS,
  suggestionLine,
  type StudioStep,
  type VehicleGuess,
} from "@/lib/studio-flow"

const sheetClass = "dark h-[86dvh]! max-h-[86dvh]! gap-0 overflow-hidden border-border bg-background text-foreground"

type UploadState = {
  id: string
  url: string
  kind: PhotoKind
  width: number
  height: number
  headOn?: boolean
  calipersHidden?: boolean
}
type ShopTheme = { slug: string; name: string; accent: string; tagline: string; categories: string[] }
type BuildMod = { product: Product; options: RenderOptions }

export function StudioApp({
  initialCategory,
  shop,
  embed = false,
}: {
  initialCategory?: CategoryId
  shop?: ShopTheme | null
  embed?: boolean
}) {
  const [step, setStep] = useState<StudioStep>(1)
  const [lockNote, setLockNote] = useState("")
  const [kind, setKind] = useState<PhotoKind>("exterior")
  const [category, setCategory] = useState<CategoryId>(initialCategory || "wheels")
  const [build, setBuild] = useState<BuildMod[]>([])
  const [editing, setEditing] = useState<Product | null>(null)
  const [options, setOptions] = useState<RenderOptions>({})
  const [upload, setUpload] = useState<UploadState | null>(null)
  const [carLabel, setCarLabel] = useState("")
  const [stack, setStack] = useState<RenderDTO[]>([])
  const [active, setActive] = useState<RenderDTO | null>(null)
  const [variants, setVariants] = useState<RenderDTO[]>([])
  const [credits, setCredits] = useState<CreditSnapshot | null>(null)
  const [demo, setDemo] = useState(true)
  const [busy, setBusy] = useState<"upload" | "render" | null>(null)
  const [error, setError] = useState("")
  const [paywall, setPaywall] = useState<null | "auth" | "pay">(null)
  const [group, setGroup] = useState<ModGroup | null>(null)
  const [changeOpen, setChangeOpen] = useState(false)
  const [shareUrl, setShareUrl] = useState("")
  const [vehicle, setVehicle] = useState<VehicleQuery | null>(null)
  const [vehicleConfirmed, setVehicleConfirmed] = useState(false)
  const [draft, setDraft] = useState({ year: "", make: "", model: "", trim: "" })
  const [quoteCity, setQuoteCity] = useState("")
  const [detection, setDetection] = useState<PhotoDetection | null>(null)
  const [detecting, setDetecting] = useState(false)
  const [spec, setSpec] = useState<FitmentSpec | null>(null)
  const [zip, setZip] = useState("")
  const [compareOriginal, setCompareOriginal] = useState(false)

  const flow = {
    hasPhoto: Boolean(upload),
    vehicleConfirmed,
    modCount: build.length,
    hasRender: Boolean(active),
    detecting,
  }
  const primary = primaryAction(step, flow)
  const guess = detection ? toGuess(detection) : null

  const fitKey =
    vehicle?.year && vehicle.make && vehicle.model && vehicle.listed !== false && vehicle.class !== "motorcycle"
      ? `${vehicle.year}|${vehicle.make}|${vehicle.model}|${vehicle.trim ?? ""}`
      : ""
  const [specKey, setSpecKey] = useState(fitKey)
  if (fitKey !== specKey) {
    setSpecKey(fitKey)
    if (!fitKey) setSpec(null)
  }

  useEffect(() => {
    void fetch("/api/session")
      .then((response) => response.json())
      .then((body) => {
        setCredits(body.credits)
        setDemo(Boolean(body.provider?.demo))
      })
      .catch(() => setError("Could not load your credit balance."))
  }, [])

  useEffect(() => {
    if (!fitKey || !vehicle?.make || !vehicle.model) return
    const params = new URLSearchParams({ make: vehicle.make, model: vehicle.model })
    if (vehicle.year) params.set("year", String(vehicle.year))
    if (vehicle.trim) params.set("trim", vehicle.trim)
    let cancel = false
    void fetch(`/api/fitment?${params}`)
      .then((response) => response.json())
      .then((body) => {
        if (!cancel) setSpec(body.spec ?? null)
      })
      .catch(() => {
        if (!cancel) setSpec(null)
      })
    return () => {
      cancel = true
    }
  }, [fitKey, vehicle])

  useEffect(() => {
    if (paywall) trackClient("paywall_viewed", { gate: paywall === "auth" ? "auth" : "plan" })
  }, [paywall])

  const mods = useMemo(
    () =>
      (stack.length ? stack : build).map((item) => ({
        productId: "productId" in item ? item.productId : item.product.id,
        label: "label" in item ? item.label : productTitle(item.product),
        option: "optionLabel" in item ? item.optionLabel : "",
      })),
    [stack, build],
  )

  async function useSample(src: string) {
    const response = await fetch(src)
    const blob = await response.blob()
    await uploadPhoto(new File([blob], "sample.jpg", { type: blob.type || "image/jpeg" }))
  }

  async function uploadPhoto(file: File) {
    setBusy("upload")
    setError("")
    setVehicleConfirmed(false)
    setDetection(null)
    try {
      const prepared = await prepareUpload(file)
      const form = new FormData()
      form.set("file", prepared)
      form.set("kind", kind)
      const response = await fetch("/api/upload", { method: "POST", body: form })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error?.message || "Upload failed")
      setUpload(body.upload)
      setStack([])
      setActive(null)
      setVariants([])
      setBuild([])
      setDetecting(true)
      const detected = await fetch("/api/detect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uploadId: body.upload.id }),
      }).then((result) => result.json())
      if (detected.detection) applyGuess(detected.detection as PhotoDetection, body.upload.kind)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Upload failed")
    } finally {
      setDetecting(false)
      setBusy(null)
    }
  }

  function applyGuess(next: PhotoDetection, uploadKind: PhotoKind) {
    const photoKind = next.kind || uploadKind
    setKind(photoKind)
    setDetection({ ...next, kind: photoKind })
    setUpload((current) => (current ? { ...current, kind: photoKind, headOn: photoKind === "exterior" && next.headOn } : current))
    const prefill = prefillFromDetection(toGuess({ ...next, kind: photoKind }))
    setDraft({
      year: prefill.year ? String(prefill.year) : "",
      make: prefill.make,
      model: prefill.model,
      trim: prefill.trim,
    })
    const label = [prefill.color, prefill.year, prefill.make, prefill.model, prefill.trim].filter(Boolean).join(" ")
    if (label) setCarLabel(label)
    setVehicle({
      year: prefill.year,
      make: prefill.make,
      model: prefill.model,
      trim: prefill.trim,
      body: prefill.body,
      class: next.vehicleClass || "car",
      listed: true,
    })
  }

  function confirmVehicle(next?: PickedVehicle) {
    const make = (next?.make || draft.make).trim()
    const model = (next?.model || draft.model).trim()
    if (!make || !model) {
      setLockNote("Enter a make and a model, then confirm.")
      return
    }
    const year = next ? next.year : parseVehicleYear(draft.year)
    const trim = next?.trim || draft.trim.trim()
    const vehicleClass = next?.class || detection?.vehicleClass || vehicle?.class || "car"
    setDraft({ year: year ? String(year) : "", make, model, trim })
    setVehicle({
      year,
      make,
      model,
      trim,
      body: next?.body || detection?.body || vehicle?.body,
      class: vehicleClass,
      listed: next ? next.listed : true,
    })
    setCarLabel([year, make, model, trim].filter(Boolean).join(" "))
    setVehicleConfirmed(true)
    setChangeOpen(false)
    setLockNote("")
  }

  function toggleMod(item: Product) {
    setBuild((current) => {
      if (current.some((row) => row.product.id === item.id)) return current.filter((row) => row.product.id !== item.id)
      return [...current, { product: item, options: normalizeOptions(item) }]
    })
    setEditing(item)
    setOptions(normalizeOptions(item))
    setCategory(item.category)
    setKind(kindOf(item.category))
    trackClient("part_chosen", { category: item.category, part: item.id })
  }

  function updateOptions(next: RenderOptions) {
    setOptions(next)
    if (!editing) return
    setBuild((rows) => rows.map((row) => (row.product.id === editing.id ? { ...row, options: next } : row)))
  }

  async function renderBuild() {
    if (!upload || !build.length) return
    setBusy("render")
    setError("")
    setShareUrl("")
    let parent: string | null = null
    const done: RenderDTO[] = []
    for (const mod of build) {
      const response = await fetch("/api/render", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          uploadId: upload.id,
          productId: mod.product.id,
          options: mod.options,
          parentRenderId: parent,
          stack: Boolean(parent),
          carLabel,
          vehicle: vehicle
            ? { year: vehicle.year, make: vehicle.make, model: vehicle.model, trim: vehicle.trim || null }
            : undefined,
          shopSlug: shop?.slug,
          photoKind: kindOf(mod.product.category),
        }),
      })
      const body = await response.json()
      if (body.credits) setCredits(body.credits)
      if (!response.ok) {
        if (body.error?.code === "auth_required") setPaywall("auth")
        if (body.error?.code === "payment_required" || body.error?.code === "plan_required") setPaywall("pay")
        setError(body.error?.message || "Render failed")
        setBusy(null)
        if (done.length) {
          setStack(done)
          setActive(done[done.length - 1] ?? null)
        }
        return
      }
      const rendered = body.render as RenderDTO
      const pair = (Array.isArray(body.variants) ? body.variants : [rendered]) as RenderDTO[]
      setVariants(pair)
      parent = (pair[0] ?? rendered).id
      done.push(pair[0] ?? rendered)
      setActive(pair[0] ?? rendered)
      setStack([...done])
    }
    setBusy(null)
  }

  async function share() {
    if (!active) return
    const response = await fetch(`/api/renders/${active.id}/share`, { method: "POST" })
    const body = await response.json()
    if (!response.ok) {
      setError(body.error?.message || "Could not share")
      return
    }
    setShareUrl(body.url)
    await navigator.clipboard?.writeText(body.url).catch(() => undefined)
  }

  function goTo(next: StudioStep) {
    const reason = enterReason(next, flow)
    if (reason && next > step) {
      setLockNote(reason)
      return
    }
    setLockNote("")
    setStep(next)
  }

  function onPrimary() {
    if (primary.disabled) return
    if (step === 4 && !active) {
      void renderBuild()
      return
    }
    if (step === 5) {
      void share()
      return
    }
    goTo((step + 1) as StudioStep)
  }

  const framed = active
    ? compareSource({
        beforeUrl: active.beforeUrl,
        originalUrl: active.originalUrl,
        parentRenderId: active.parentRenderId,
        compareOriginal,
      })
    : null
  const creditLabel = credits
    ? !credits.signedIn
      ? "Sign in"
      : credits.introRemaining > 0
        ? `${credits.introRemaining} of ${credits.introAllowance} intro`
        : credits.planName
          ? `${credits.planName} · ${credits.planRemaining + credits.bonusRemaining + credits.topupRemaining} left`
          : credits.bonusRemaining > 0
            ? `${credits.bonusRemaining} bonus`
            : credits.topupRemaining > 0
              ? `${credits.topupRemaining} top-up`
              : "Subscribe"
    : "…"
  const groups = modGroups()

  return (
    <div className="dark min-h-dvh bg-background text-foreground" data-studio-step={step} style={shop ? ({ ["--shop" as string]: shop.accent } as CSSProperties) : undefined}>
      <header className="flex items-center justify-between gap-3 border-b px-4 py-3">
        <div>
          {shop ? (
            embed ? (
              <div className="font-heading text-lg" style={{ color: shop.accent }}>{shop.name}</div>
            ) : (
              <Link href={`/shop/${shop.slug}`} className="inline-flex min-h-11 items-center font-heading text-lg" style={{ color: shop.accent }}>{shop.name}</Link>
            )
          ) : (
            <Link href="/" className="inline-flex min-h-11 items-center" aria-label="My Custom Ride home"><Wordmark size="sm" /></Link>
          )}
          <p className="text-xs text-muted-foreground">{shop ? shop.tagline : BRAND_TAGLINE}</p>
        </div>
        {embed ? null : (
          <Link href="/account" className="inline-flex min-h-11 items-center rounded-full border px-3 text-sm">{creditLabel}</Link>
        )}
      </header>
      {demo ? (
        <p className="bg-primary/15 px-4 py-2 text-sm">
          Demo mode. No image API key is set, so renders are labeled previews, not model edits.
        </p>
      ) : null}
      <div className="mx-auto max-w-3xl px-4 pt-4 pb-40">
        <ol className="grid grid-cols-5 gap-1" aria-label="Studio steps">
          {STUDIO_STEPS.map((item) => {
            const reason = enterReason(item.id, flow)
            const locked = Boolean(reason) && item.id > step
            const current = item.id === step
            const done = item.id < step && !reason
            return (
              <li key={item.id}>
                <button
                  type="button"
                  aria-current={current ? "step" : undefined}
                  aria-disabled={locked}
                  title={locked ? reason || "" : item.label}
                  onClick={() => goTo(item.id)}
                  className="flex w-full flex-col items-center gap-1 rounded-xl px-1 py-1 text-center"
                >
                  <span className={`grid size-8 place-items-center rounded-full text-sm ${current ? "bg-primary text-primary-foreground" : done ? "bg-primary/20 text-foreground" : "bg-muted text-muted-foreground"}`}>
                    {item.id}
                  </span>
                  <span className={`text-[10px] leading-tight ${current ? "text-foreground" : "text-muted-foreground"}`}>{item.short}</span>
                </button>
              </li>
            )
          })}
        </ol>
        <h1 className="mt-4 font-heading text-3xl">{STUDIO_STEPS[step - 1].label}</h1>
        {lockNote ? <p className="mt-2 text-sm text-muted-foreground" role="status">{lockNote}</p> : null}
        {error ? <p className="mt-3 text-sm text-destructive" role="alert">{error}</p> : null}

        {step === 1 ? (
          <div className="mt-4 grid gap-4">
            <p className="text-sm text-muted-foreground">Start with a photo of your vehicle. The next step asks you to confirm what it is.</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="grid min-h-28 cursor-pointer place-items-center rounded-2xl border border-dashed border-[#22E6FF]/40 p-4 text-center">
                <span className="text-sm">{busy === "upload" ? "Preparing…" : "Take a photo"}</span>
                <input className="sr-only" type="file" accept="image/*" capture="environment" onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadPhoto(file) }} />
              </label>
              <label className="grid min-h-28 cursor-pointer place-items-center rounded-2xl border border-dashed border-[#22E6FF]/40 p-4 text-center">
                <span className="text-sm">{busy === "upload" ? "Preparing…" : "Choose from library"}</span>
                <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadPhoto(file) }} />
              </label>
            </div>
            {upload ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={upload.url} alt="Your uploaded vehicle" className="aspect-[4/3] w-full rounded-2xl bg-black object-contain" />
            ) : null}
            <div className="grid gap-2 sm:grid-cols-2">
              <SampleButton label="Catalog stand-in" src="/samples/ram-side.jpg" onClick={() => void useSample("/samples/ram-side.jpg")} />
              <SampleButton label="Cabin stand-in" src="/samples/ram-cabin.jpg" onClick={() => void useSample("/samples/ram-cabin.jpg")} />
              <SampleButton label="Exterior stand-in" src="/samples/sedan.jpg" onClick={() => void useSample("/samples/sedan.jpg")} />
              <SampleButton label="Yamaha MT-07 stand-in" src="/samples/motorcycle-mt07.jpg" onClick={() => void useSample("/samples/motorcycle-mt07.jpg")} />
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="mt-4 grid gap-4">
            <div className="rounded-2xl border p-4" data-suggestion>
              {detecting ? <p>Checking the photo…</p> : null}
              {guess ? (
                <>
                  <p className="font-heading text-2xl">{suggestionLine(guess)}</p>
                  <p className="mt-2 text-sm text-muted-foreground">{confidenceLabel(guess.confidence)}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {guess.kind === "interior" ? "Interior photo" : "Exterior photo"}
                    {guess.body ? ` · ${guess.body}` : ""}
                    {isShown(guess.color, guess.confidence) ? ` · ${guess.color}` : ""}
                  </p>
                </>
              ) : detecting ? null : (
                <p>We could not tell the vehicle from this photo. Enter it below.</p>
              )}
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                <Field label="Year" value={draft.year} onChange={(year) => { setDraft((current) => ({ ...current, year })); setVehicleConfirmed(false) }} />
                <Field label="Make" value={draft.make} onChange={(make) => { setDraft((current) => ({ ...current, make })); setVehicleConfirmed(false) }} />
                <Field label="Model" value={draft.model} onChange={(model) => { setDraft((current) => ({ ...current, model })); setVehicleConfirmed(false) }} />
                <Field label="Trim" value={draft.trim} onChange={(trim) => { setDraft((current) => ({ ...current, trim })); setVehicleConfirmed(false) }} />
              </div>
              <div className="mt-4 flex gap-2">
                <Button type="button" className="h-12 flex-1" onClick={() => confirmVehicle()}>Confirm</Button>
                <Button type="button" variant="outline" className="h-12 flex-1" onClick={() => setChangeOpen(true)}>Change</Button>
              </div>
              {vehicleConfirmed ? <p className="mt-3 text-sm" role="status">Vehicle confirmed. Continue to mods.</p> : null}
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="mt-4 grid gap-4">
            <p className="text-sm text-muted-foreground">Nothing is selected. Open any category and add as many mods as you want. Fitment badges are information, not a block.</p>
            <div>
              <h2 className="text-sm text-muted-foreground">Your build</h2>
              {build.length ? (
                <ul className="mt-2 grid gap-2">
                  {build.map((item) => (
                    <li key={item.product.id} className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2">
                      <span className="text-sm">{productTitle(item.product)}</span>
                      <button type="button" className="min-h-11 text-sm underline" onClick={() => setBuild((rows) => rows.filter((row) => row.product.id !== item.product.id))}>Remove</button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm">No mods yet.</p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {groups.map((item) => {
                const count = build.filter((row) => row.product.category === item.category && (!item.section || row.product.section === item.section || row.product.region === item.section)).length
                return (
                  <button key={item.id} type="button" className="min-h-16 rounded-2xl border px-3 py-3 text-left" onClick={() => { setGroup(item); setCategory(item.category) }}>
                    <span className="block text-sm">{item.label}</span>
                    <span className="text-xs text-muted-foreground">{count ? `${count} in this build` : "Add"}</span>
                  </button>
                )
              })}
            </div>
          </div>
        ) : null}

        {step === 4 ? (
          <div className="mt-4 grid gap-3">
            {active && framed ? (
              <BeforeAfter key={sliderIdentity(active.id, framed.url)} before={framed.url} after={active.imageUrl} beforeLabel={framed.label} />
            ) : upload ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={upload.url} alt="Your uploaded vehicle" className="aspect-[4/3] w-full rounded-2xl bg-black object-contain" />
            ) : null}
            <ul className="grid gap-1 text-sm text-muted-foreground">
              {build.map((item) => <li key={item.product.id}>{productTitle(item.product)}</li>)}
            </ul>
            {variants.length > 1 ? (
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="Pick a version">
                {variants.map((item, index) => (
                  <button key={item.id} type="button" aria-pressed={active?.id === item.id} className="overflow-hidden rounded-xl border text-left aria-pressed:border-primary" onClick={() => setActive(item)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={item.imageUrl} alt="" className="aspect-[4/3] w-full bg-black object-contain" />
                    <span className="block px-2 py-1.5 text-sm">Version {index + 1}</span>
                  </button>
                ))}
              </div>
            ) : null}
            {active?.parentRenderId ? (
              <label className="inline-flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" checked={compareOriginal} onChange={(event) => setCompareOriginal(event.target.checked)} />
                Compare to the original photo
              </label>
            ) : null}
            {active?.demo ? <p className="text-xs text-muted-foreground">Demo preview. The saved file is not watermarked. A shared link still says Made with My Custom Ride.</p> : null}
          </div>
        ) : null}

        {step === 5 ? (
          <div className="mt-4 grid gap-4">
            {active && framed ? (
              <BeforeAfter key={sliderIdentity(active.id, `${framed.url}-parts`)} before={framed.url} after={active.imageUrl} beforeLabel={framed.label} />
            ) : null}
            <ShopPanel zip={zip} onZip={setZip} onCity={setQuoteCity} kind={shopKind(editing, vehicle)} />
            <GetThisLook render={active} mods={mods} shopName={shop?.name} carLabel={carLabel} city={quoteCity} />
            <div className="flex flex-wrap gap-3 text-sm">
              {active ? <a className="inline-flex min-h-11 items-center underline" href={`${active.imageUrl}?download=1`}>Download</a> : null}
              {shareUrl ? <p className="break-all">Link copied. {shareUrl}</p> : null}
            </div>
          </div>
        ) : null}
      </div>

      <div className="fixed inset-x-0 bottom-[var(--consent-bar,0px)] z-40 border-t bg-background/95 p-3 backdrop-blur">
        <div className="mx-auto flex max-w-3xl gap-2">
          {step > 1 ? (
            <Button type="button" variant="outline" className="h-12 px-4" onClick={() => goTo((step - 1) as StudioStep)}>Back</Button>
          ) : null}
          <Button type="button" className="h-12 flex-1" disabled={primary.disabled || busy !== null} onClick={onPrimary}>
            {busy === "render" ? "Rendering…" : primary.label}
          </Button>
        </div>
        {primary.reason ? <p className="mx-auto mt-2 max-w-3xl text-sm text-muted-foreground" role="status">{primary.reason}</p> : null}
      </div>

      <Sheet open={group !== null} onOpenChange={(open) => setGroup(open ? group : null)}>
        <SheetContent side="bottom" className={sheetClass}>
          <div className="mx-auto mt-2 h-1.5 w-12 shrink-0 rounded-full bg-muted" />
          <SheetHeader className="shrink-0">
            <SheetTitle>{group?.label}</SheetTitle>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col px-4 pb-4">
            {group ? (
              <ProductBrowser
                category={group.category}
                onCategory={setCategory}
                product={editing && editing.category === group.category ? editing : null}
                onProduct={toggleMod}
                options={options}
                onOptions={updateOptions}
                kind={kindOf(group.category)}
                allowed={[group.category]}
                showCarousel={false}
                vehicle={vehicle}
                spec={spec}
                focusSection={group.section ?? null}
                pickedIds={build.map((item) => item.product.id)}
              />
            ) : null}
            {editing?.id.startsWith("custom-") ? (
              <label className="mt-3 grid gap-1 text-sm">
                Describe your mod
                <textarea
                  className="min-h-20 rounded-lg border bg-background px-3 py-2"
                  value={options.text || ""}
                  onChange={(event) => updateOptions({ ...options, text: event.target.value.slice(0, 180) })}
                />
              </label>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={changeOpen} onOpenChange={setChangeOpen}>
        <SheetContent side="bottom" className={sheetClass}>
          <div className="mx-auto mt-2 h-1.5 w-12 shrink-0 rounded-full bg-muted" />
          <SheetHeader className="shrink-0">
            <SheetTitle>Change vehicle</SheetTitle>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-28">
            <VehiclePicker
              kind={kind}
              seed={{
                year: parseVehicleYear(draft.year),
                make: draft.make,
                model: draft.model,
                trim: draft.trim,
                class: vehicle?.class || detection?.vehicleClass || "car",
              }}
              onPicked={(next) => {
                setDraft({ year: next.year ? String(next.year) : "", make: next.make, model: next.model, trim: next.trim || "" })
                setVehicleConfirmed(false)
              }}
              onUseSample={() => undefined}
              onUnlisted={(next) => confirmVehicle(next)}
            />
            <Button type="button" className="mt-4 h-12 w-full" onClick={() => confirmVehicle()}>Use this vehicle</Button>
          </div>
        </SheetContent>
      </Sheet>

      <Dialog open={paywall !== null} onOpenChange={(open) => setPaywall(open ? paywall : null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{paywall === "auth" ? "Sign in to render" : "Choose a plan"}</DialogTitle>
            <DialogDescription>
              {paywall === "auth"
                ? "The first five renders after sign-in include every feature. The saved file is not watermarked. A shared link still says Made with My Custom Ride."
                : "Those five renders are used. Driver is $9.99 a month for 100 renders. Pro is $19.99 for 300, with HD, two versions, and priority. Business is $49 for 1,000, with logo and fleet wraps and commercial use."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            <Link href="/account" className="inline-flex h-11 items-center rounded-lg bg-primary px-4 text-primary-foreground">Account</Link>
            <Link href="/pricing" className="inline-flex h-11 items-center rounded-lg border px-4">See plans</Link>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function toGuess(detection: PhotoDetection): VehicleGuess {
  return {
    kind: detection.kind,
    vehicleClass: detection.vehicleClass,
    make: detection.make,
    model: detection.model,
    year: detection.year,
    yearMin: detection.yearMin ?? null,
    yearMax: detection.yearMax ?? null,
    trim: detection.trim ?? null,
    body: detection.body ?? null,
    color: detection.color ?? null,
    confidence: detection.confidence ?? 0.3,
  }
}

function isShown(value: string | null, confidence: number) {
  return Boolean(value) && confidence >= 0.6
}

function SampleButton({ label, src, onClick }: { label: string; src: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="overflow-hidden rounded-xl border text-left">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" className="aspect-[16/10] w-full object-cover" />
      <span className="block px-3 py-2 text-sm">{label}</span>
    </button>
  )
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="grid gap-1 text-sm">
      {label}
      <input className="h-11 rounded-lg border bg-background px-3" value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  )
}

function shopKind(product: Product | null, vehicle: VehicleQuery | null) {
  if (product && audienceOf(product.category) === "motorcycle") return "motorcycle"
  if (!product && vehicle?.class === "motorcycle") return "motorcycle"
  if (product?.category === "upholstery") return "upholstery"
  if (product?.category === "audio") return "audio"
  if (product?.category === "calipers") return "calipers"
  if (product?.category === "underglow") return "underglow"
  if (product?.category === "interior") return "interior"
  if (product?.category === "tint") return "tint"
  if (product?.category === "paint" || product?.category === "decal" || product?.category === "fleet" || product?.category === "wrap" || product?.category === "bodykit") return "wrap"
  return "wheels"
}
