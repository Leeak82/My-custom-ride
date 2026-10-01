"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { motion, useReducedMotion } from "framer-motion"
import { audienceOf, catalog, kindOf, normalizeOptions, optionLabel, productTitle, type CategoryId, type InteriorSection, type PhotoKind, type Product, type RenderOptions, type VehicleQuery } from "@/lib/catalog"
import { categoryForCabinRegion } from "@/lib/cabin"
import type { CreditSnapshot, RenderDTO } from "@/lib/dto"
import { Wordmark } from "@/components/brand/wordmark"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { BeforeAfter } from "@/components/studio/before-after"
import { GetThisLook } from "@/components/studio/get-this-look"
import { prepareUpload } from "@/components/studio/prepare-image"
import { PresetStrip, ProductBrowser } from "@/components/studio/product-browser"
import { VehiclePicker, type PickedVehicle } from "@/components/studio/vehicle-picker"
import { DetectCard } from "@/components/studio/detect-card"
import { AssistantPanel } from "@/components/studio/assistant-panel"
import { trackClient } from "@/lib/track-client"
import { ShopPanel } from "@/components/studio/shop-panel"
import type { PhotoDetection } from "@/lib/vision/detect"
import { parseVehicleYear } from "@/lib/vehicles/picker-state"
import { compareSource, detectionForUpload, lookTitle, MOBILE_BAR_CLEARANCE, MOBILE_PICKER_FIRST, MOBILE_SAMPLES_SECOND, sliderIdentity } from "@/lib/studio-layout"
import type { FitmentSpec } from "@/lib/fitment/types"

const sheetClass =
  "dark h-[86dvh]! max-h-[86dvh]! gap-0 overflow-hidden border-border bg-background text-foreground"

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

export function StudioApp({
  initialCategory = "wheels",
  shop,
  embed = false,
}: {
  initialCategory?: CategoryId
  shop?: ShopTheme | null
  embed?: boolean
}) {
  const reduce = useReducedMotion()
  const allowed = shop?.categories
  const starting = catalog.categories.find((item) => item.id === initialCategory)?.id || "wheels"
  const [kind, setKind] = useState<PhotoKind>(starting === "interior" ? "interior" : "exterior")
  const [category, setCategory] = useState<CategoryId>(kind === "interior" ? "interior" : starting)
  const [product, setProduct] = useState<Product | null>(null)
  const [options, setOptions] = useState<RenderOptions>({})
  const [upload, setUpload] = useState<UploadState | null>(null)
  const [carLabel, setCarLabel] = useState("")
  const [stackOn, setStackOn] = useState(true)
  const [stack, setStack] = useState<RenderDTO[]>([])
  const [active, setActive] = useState<RenderDTO | null>(null)
  const [variants, setVariants] = useState<RenderDTO[]>([])
  const [credits, setCredits] = useState<CreditSnapshot | null>(null)
  const [demo, setDemo] = useState(true)
  const [busy, setBusy] = useState<"upload" | "render" | null>(null)
  const [error, setError] = useState("")
  const [paywall, setPaywall] = useState<null | "auth" | "pay">(null)
  const [partsOpen, setPartsOpen] = useState(false)
  const [lookOpen, setLookOpen] = useState(false)
  const [compare, setCompare] = useState<string[]>([])
  const [shareUrl, setShareUrl] = useState("")
  const [vehicle, setVehicle] = useState<VehicleQuery | null>(null)
  const [quoteCity, setQuoteCity] = useState("")
  const [detection, setDetection] = useState<PhotoDetection | null>(null)
  const [spec, setSpec] = useState<FitmentSpec | null>(null)
  const [zip, setZip] = useState("")
  const [compareOriginal, setCompareOriginal] = useState(false)
  const [focusSection, setFocusSection] = useState<InteriorSection | null>(null)

  const vehicleClass = vehicle?.class
  const [seenClass, setSeenClass] = useState(vehicleClass)
  if (vehicleClass !== seenClass) {
    setSeenClass(vehicleClass)
    if (vehicleClass === "motorcycle" && audienceOf(category) === "car") {
      setCategory("exhaust")
      setKind("exterior")
      setProduct(null)
    } else if (vehicleClass !== "motorcycle" && audienceOf(category) === "motorcycle") {
      setCategory("wheels")
      setProduct(null)
    }
  }

  const fitKey =
    category === "wheels" &&
    vehicle?.year &&
    vehicle.make &&
    vehicle.model &&
    vehicle.listed !== false &&
    vehicle.class !== "motorcycle"
      ? `${vehicle.year}|${vehicle.make}|${vehicle.model}|${vehicle.trim ?? ""}`
      : ""
  const [specKey, setSpecKey] = useState(fitKey)
  if (fitKey !== specKey) {
    setSpecKey(fitKey)
    if (!fitKey) setSpec(null)
  }

  const activeIdentity = active?.id ?? ""
  const [compareIdentity, setCompareIdentity] = useState(activeIdentity)
  if (activeIdentity !== compareIdentity) {
    setCompareIdentity(activeIdentity)
    setCompareOriginal(false)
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
  }, [fitKey, vehicle, category])

  const mods = useMemo(
    () =>
      (stack.length ? stack : active ? [active] : []).map((item) => ({
        productId: item.productId,
        label: item.label,
        option: item.optionLabel,
      })),
    [stack, active],
  )

  async function uploadPhoto(file: File, nextKind: PhotoKind) {
    setBusy("upload")
    setError("")
    try {
      const prepared = await prepareUpload(file)
      const form = new FormData()
      form.set("file", prepared)
      form.set("kind", nextKind)
      const response = await fetch("/api/upload", { method: "POST", body: form })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error?.message || "Upload failed")
      setUpload(body.upload)
      setKind(body.upload.kind)
      setStack([])
      setActive(null)
      setVariants([])
      setDetection(null)
      if (body.upload.kind === "interior") setCategory("interior")
      void fetch("/api/detect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uploadId: body.upload.id }),
      })
        .then((response) => response.json())
        .then((detected) => {
          if (detected.detection) {
            const next = detectionForUpload(body.upload.kind, detected.detection)
            setDetection(next)
            const focus = categoryForCabinRegion(next.cabinRegion)
            if (focus) {
              setKind("interior")
              setCategory(focus.category)
              setFocusSection(focus.section)
            }
          }
        })
        .catch(() => undefined)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Upload failed")
    } finally {
      setBusy(null)
    }
  }

  async function uploadSample(src: string, nextKind: PhotoKind, car?: string) {
    if (car) setCarLabel(car)
    const response = await fetch(src)
    const blob = await response.blob()
    await uploadPhoto(new File([blob], "sample.jpg", { type: "image/jpeg" }), nextKind)
  }

  async function render() {
    if (!upload || !product) {
      setError("Choose a photo and a part.")
      return
    }
    setBusy("render")
    setError("")
    setShareUrl("")
    const response = await fetch("/api/render", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        uploadId: upload.id,
        productId: product.id,
        options,
        parentRenderId: stackOn ? active?.id : null,
        stack: stackOn && Boolean(active),
        carLabel,
        vehicle: vehicle
          ? { year: vehicle.year, make: vehicle.make, model: vehicle.model, trim: vehicle.trim || null }
          : undefined,
        shopSlug: shop?.slug,
        photoKind: kind,
      }),
    })
    const body = await response.json()
    setBusy(null)
    if (body.credits) setCredits(body.credits)
    if (!response.ok) {
      if (body.error?.code === "auth_required") setPaywall("auth")
      if (body.error?.code === "payment_required" || body.error?.code === "plan_required") setPaywall("pay")
      setError(body.error?.message || "Render failed")
      return
    }
    const next = body.render as RenderDTO
    const pair = (Array.isArray(body.variants) ? body.variants : [next]) as RenderDTO[]
    setVariants(pair)
    setActive(pair[0] ?? next)
    setStack((current) => (stackOn && active ? [...current, pair[0] ?? next] : [pair[0] ?? next]))
    setPartsOpen(false)
  }

  function confirmDetection(value: {
    kind: PhotoKind
    make: string
    model: string
    year: string
    headOn: boolean
    vehicleClass: "car" | "motorcycle" | ""
  }) {
    const year = parseVehicleYear(value.year)
    const nextClass = value.vehicleClass || vehicle?.class || "car"
    const nextCategory = nextClass === "motorcycle"
      ? (audienceOf(category) === "car" ? "exhaust" : category)
      : value.kind === "interior"
        ? kindOf(category) === "interior"
          ? category
          : "interior"
        : kindOf(category) === "interior"
          ? "wheels"
          : audienceOf(category) === "motorcycle"
            ? "wheels"
            : category
    setKind(value.kind)
    setCategory(nextCategory)
    setVehicle((current) => ({
      year,
      make: value.make || current?.make || "",
      model: value.model || current?.model || "",
      listed: current?.listed !== false,
      class: nextClass,
    }))
    const label = [year, value.make, value.model].filter(Boolean).join(" ")
    if (label) setCarLabel(label)
    setUpload((current) => (current ? { ...current, headOn: value.kind === "interior" ? false : value.headOn, kind: value.kind } : current))
    setDetection(null)
    setProduct(null)
  }

  function chooseProduct(item: Product) {
    setProduct(item)
    trackClient("part_chosen", { category: item.category, part: item.id })
  }

  function applyProduct(id: string) {
    const item = catalog.products.find((product) => product.id === id)
    if (!item) return
    chooseProduct(item)
    setOptions(normalizeOptions(item))
    setCategory(item.category)
    setKind(kindOf(item.category))
  }

  function pickVariant(item: RenderDTO) {
    trackClient("variant_picked", {
      category: item.category,
      part: item.productId,
      index: Math.max(1, variants.findIndex((variant) => variant.id === item.id) + 1),
    })
    setActive(item)
    const ids = new Set(variants.map((variant) => variant.id))
    setStack((current) => [...current.filter((row) => !ids.has(row.id)), item])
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

  function addCompare() {
    if (!active) return
    setCompare((current) => (current.includes(active.id) ? current : [...current, active.id].slice(-3)))
  }

  useEffect(() => {
    if (paywall) trackClient("paywall_viewed", { gate: paywall === "auth" ? "auth" : "plan" })
  }, [paywall])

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
  const making = credits?.variants === 1 ? "Rendering…" : "Making two versions…"

  return (
    <div className="dark min-h-dvh bg-background text-foreground" style={shop ? ({ ["--shop" as string]: shop.accent } as React.CSSProperties) : undefined}>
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
          <p className="text-xs text-muted-foreground">{shop ? shop.tagline : "Same photo. Real parts."}</p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 text-sm">
          <span className="inline-flex min-h-11 items-center rounded-full border px-3">{creditLabel}</span>
          {embed ? null : <Link href="/referrals" className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">Referrals</Link>}
          {embed ? null : <Link href="/account" className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">Account</Link>}
        </div>
      </header>
      {demo ? (
        <p className="bg-primary/15 px-4 py-2 text-sm">
          Demo mode. No image API key is set, so renders are labeled previews, not model edits.
        </p>
      ) : null}
      <div className={`mx-auto grid min-w-0 max-w-7xl ${MOBILE_BAR_CLEARANCE} lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)_minmax(0,300px)] lg:gap-6 lg:p-6`}>
        <aside className="hidden min-w-0 lg:sticky lg:top-4 lg:block lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto">
          <ProductBrowser
            category={category}
            onCategory={(id) => {
              setCategory(id)
              setProduct(null)
            }}
            product={product}
            onProduct={chooseProduct}
            options={options}
            onOptions={setOptions}
            kind={kind}
            allowed={allowed}
            vehicle={vehicle}
            focusSection={focusSection}
            spec={spec}
          />
        </aside>
        <div className="min-w-0 px-4 py-4 lg:px-0">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <div className="grid gap-1">
              <Label htmlFor="car-label">{vehicle?.class === "motorcycle" ? "Motorcycle" : "Car"}</Label>
              <Input
                id="car-label"
                value={carLabel}
                onChange={(event) => setCarLabel(event.target.value)}
                placeholder={vehicle?.class === "motorcycle" ? "2022 MT-07" : "2018 Civic Si"}
                className="h-11 w-full min-w-0 max-w-56"
              />
            </div>
            <div className="flex gap-2">
              <button type="button" aria-pressed={kind === "exterior"} className="min-h-11 rounded-full border px-3 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground" onClick={() => { setKind("exterior"); setCategory(vehicle?.class === "motorcycle" ? "exhaust" : "wheels"); setProduct(null) }}>
                Exterior
              </button>
              <button type="button" aria-pressed={kind === "interior"} className="min-h-11 rounded-full border px-3 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground" onClick={() => { setKind("interior"); setCategory("interior"); setProduct(null) }}>
                Cabin
              </button>
            </div>
          </div>
            {!upload ? (
            <div className="grid gap-4">
              <div className={MOBILE_PICKER_FIRST}>
              <VehiclePicker
                kind={kind}
                onPicked={(next) => {
                  setVehicle(next)
                  setCarLabel([next.year, next.make, next.model, next.trim].filter(Boolean).join(" "))
                }}
                onUnlisted={(next, file) => {
                  setVehicle(next)
                  setCarLabel([next.year, next.make, next.model].filter(Boolean).join(" "))
                  void uploadPhoto(file, "exterior")
                }}
                onUseSample={(src, next, car) => void uploadSample(src, next, car)}
              />
              </div>
              <div className={MOBILE_SAMPLES_SECOND}>
              <Dropzone
                busy={busy === "upload"}
                onFile={(file) => void uploadPhoto(file, kind)}
                onSample={(src, next, car) => void uploadSample(src, next, car)}
                onMotorcycle={(src, car, next) => {
                  setVehicle(next)
                  void uploadSample(src, "exterior", car)
                }}
              />
              </div>
            </div>
          ) : (
            <motion.div initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} className="grid gap-3">
              {active && framed ? (
                <BeforeAfter key={sliderIdentity(active.id, framed.url)} before={framed.url} after={active.imageUrl} beforeLabel={framed.label} />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={upload.url} alt="Your uploaded car" className="aspect-[4/3] w-full rounded-2xl bg-black object-contain" />
              )}
              {upload.headOn && (product ? product.category === "wheels" : category === "wheels") ? (
                <p className="rounded-xl border border-primary/40 bg-primary/10 px-3 py-2 text-sm" role="status">
                  This photo looks head-on, so a wheel face is barely visible. A side or front-corner shot shows the face.
                </p>
              ) : null}
              {upload.calipersHidden && (product ? product.category === "calipers" : category === "calipers") ? (
                <p className="rounded-xl border border-primary/40 bg-primary/10 px-3 py-2 text-sm" role="status">
                  The calipers are not visible in this photo. A side or front-corner shot shows the caliper through the spokes.
                </p>
              ) : null}
              {variants.length > 1 && variants.some((item) => item.id === active?.id) ? (
                <div className="grid grid-cols-2 gap-2" role="group" aria-label="Pick a version">
                  {variants.map((item, index) => (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={active?.id === item.id}
                      className="overflow-hidden rounded-xl border text-left aria-pressed:border-primary aria-pressed:ring-2 aria-pressed:ring-primary"
                      onClick={() => pickVariant(item)}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={item.imageUrl} alt="" className="aspect-[4/3] w-full bg-black object-contain" />
                      <span className="block px-2 py-1.5 text-sm">Version {index + 1}</span>
                    </button>
                  ))}
                  <p className="col-span-2 text-xs text-muted-foreground">Two versions. Results vary — keep the better one.</p>
                </div>
              ) : null}
              {detection ? (
                <DetectCard
                  detection={{
                    ...detection,
                    make: detection.make ?? vehicle?.make ?? null,
                    model: detection.model ?? vehicle?.model ?? null,
                    year: detection.year ?? vehicle?.year ?? null,
                    vehicleClass: detection.vehicleClass ?? vehicle?.class ?? null,
                  }}
                  onConfirm={confirmDetection}
                />
              ) : null}
              {vehicle?.make ? (
                <p className="text-sm text-muted-foreground">
                  Catalog filtered for {[vehicle.year, vehicle.make, vehicle.model, vehicle.trim].filter(Boolean).join(" ")}
                  {vehicle.class === "motorcycle" ? " · motorcycle" : ""}
                  {vehicle.listed === false ? " · typed in, not from the NHTSA list" : ""}.
                </p>
              ) : null}
              <PresetStrip
                category={category}
                product={product}
                onProduct={chooseProduct}
                onOptions={setOptions}
                vehicle={vehicle}
                spec={spec}
              />
              {stack.length ? (
                <ul className="flex gap-2 overflow-x-auto text-sm">
                  {stack.map((item, index) => (
                    <li key={item.id}>
                      <button type="button" className="rounded-full border px-3 py-1" onClick={() => setActive(item)}>
                        {index + 1}. {item.label}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" checked={stackOn} onChange={(event) => setStackOn(event.target.checked)} />
                  Stack on the current look
                </label>
                {active?.parentRenderId ? (
                  <label className="inline-flex min-h-11 items-center gap-2 text-sm">
                    <input type="checkbox" checked={compareOriginal} onChange={(event) => setCompareOriginal(event.target.checked)} />
                    Compare to the original photo
                  </label>
                ) : null}
                <Button type="button" variant="outline" className="h-11" onClick={addCompare} disabled={!active}>
                  Add to compare{compare.length ? ` (${compare.length})` : ""}
                </Button>
                {compare.length >= 2 ? (
                  <Link href={`/compare?ids=${compare.join(",")}`} className="inline-flex h-11 items-center underline">
                    Open compare
                  </Link>
                ) : null}
                <Button type="button" variant="outline" className="h-11" onClick={() => void share()} disabled={!active}>
                  Share
                </Button>
                {active ? (
                  <a className="inline-flex h-11 items-center underline" href={`${active.imageUrl}?download=1`}>
                    Download
                  </a>
                ) : null}
                {active?.category === "fleet" ? (
                  <a className="inline-flex h-11 items-center underline" href={`/api/renders/${active.id}/proof`}>
                    Proof PDF
                  </a>
                ) : null}
              </div>
              {shareUrl ? <p className="text-sm break-all">Link copied. {shareUrl}</p> : null}
              {active?.demo ? <p className="text-xs text-muted-foreground">Demo preview. The saved file is not watermarked. A shared link still says Made with My Custom Ride.</p> : null}
              {active && !active.demo ? (
                <p className="text-xs text-muted-foreground">
                  {active.model} · est. ${active.costUsd.toFixed(3)} · QA inside {active.qa.inside.toFixed(1)}
                  {" · saved without a watermark. Shared links still say Made with My Custom Ride."}
                </p>
              ) : null}
            </motion.div>
          )}
          {error ? <p className="mt-3 text-sm text-destructive" role="alert">{error}</p> : null}
          <div className="mt-3 hidden items-center justify-between gap-3 lg:flex">
            <p className="text-sm text-muted-foreground" role="status">
              {busy === "render" ? making : product ? `${productTitle(product)}${optionLabel(product, options) ? ` · ${optionLabel(product, options)}` : ""}` : "Pick a part."}
            </p>
            <Button type="button" className="h-12 px-6" disabled={busy !== null} onClick={() => void render()}>
              {busy === "render" ? "Rendering…" : "Render this part"}
            </Button>
          </div>
          <p className="mt-3 text-sm text-muted-foreground lg:hidden" role="status">
            {busy === "render" ? making : product ? `${productTitle(product)}${optionLabel(product, options) ? ` · ${optionLabel(product, options)}` : ""}` : "Pick a part."}
          </p>
        </div>
        <aside className="hidden min-w-0 gap-4 px-4 lg:sticky lg:top-4 lg:grid lg:max-h-[calc(100dvh-2rem)] lg:grid-cols-[minmax(0,1fr)] lg:overflow-y-auto lg:px-0">
          <AssistantPanel vehicle={vehicle} zip={zip} kind={kind} onApply={applyProduct} />
          <ShopPanel zip={zip} onZip={setZip} onCity={setQuoteCity} kind={shopKind(product, vehicle)} />
          <GetThisLook render={active} mods={mods} shopName={shop?.name} carLabel={carLabel} city={quoteCity} />
        </aside>
      </div>
      <div data-studio-bar className="sticky bottom-[var(--consent-bar,0px)] z-40 flex gap-2 border-t bg-background/95 p-3 backdrop-blur lg:hidden">
        <Button type="button" variant="outline" className="h-12 flex-1" onClick={() => setPartsOpen(true)}>
          Parts
        </Button>
        <Button type="button" className="h-12 flex-[2]" disabled={busy !== null} onClick={() => void render()}>
          {busy === "render" ? "Rendering…" : "Render this"}
        </Button>
        <Button type="button" variant="outline" className="h-12" onClick={() => setLookOpen(true)}>
          Ask
        </Button>
      </div>
      <Sheet open={partsOpen} onOpenChange={setPartsOpen}>
        <SheetContent side="bottom" className={sheetClass}>
          <SheetHeader className="shrink-0">
            <SheetTitle>Choose a part</SheetTitle>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col px-4 pb-4">
            <ProductBrowser
              category={category}
              onCategory={(id) => {
                setCategory(id)
                setProduct(null)
              }}
              product={product}
              onProduct={(item) => {
                chooseProduct(item)
                setPartsOpen(false)
              }}
              options={options}
              onOptions={setOptions}
              kind={kind}
              allowed={allowed}
              vehicle={vehicle}
              spec={spec}
              focusSection={focusSection}
            />
          </div>
        </SheetContent>
      </Sheet>
      <Sheet open={lookOpen} onOpenChange={setLookOpen}>
        <SheetContent side="bottom" className={sheetClass}>
          <SheetHeader className="shrink-0">
            <SheetTitle className="line-clamp-3">{lookTitle(mods)}</SheetTitle>
          </SheetHeader>
          <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto px-4 pb-28">
            <AssistantPanel vehicle={vehicle} zip={zip} kind={kind} onApply={applyProduct} />
            <ShopPanel zip={zip} onZip={setZip} onCity={setQuoteCity} kind={shopKind(product, vehicle)} />
            <GetThisLook render={active} mods={mods} shopName={shop?.name} carLabel={carLabel} city={quoteCity} />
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
                : "Those five renders are used. Driver is $9.99 a month for 100 renders. Pro is $19.99 for 300, with HD, two versions, and priority. Business is $49 for 1,000, with logo and fleet wraps and commercial use. Annual is about two months free. A $4.99 top-up adds 25 renders."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            <Link href="/account" className="inline-flex h-11 items-center rounded-lg bg-primary px-4 text-primary-foreground">Account</Link>
            <Link href="/referrals" className="inline-flex h-11 items-center rounded-lg border px-4">Referrals</Link>
            <Link href="/pricing" className="inline-flex h-11 items-center rounded-lg border px-4">See plans</Link>
          </div>
        </DialogContent>
      </Dialog>
    </div>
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

function Dropzone({
  busy,
  onFile,
  onSample,
  onMotorcycle,
}: {
  busy: boolean
  onFile: (file: File) => void
  onSample: (src: string, kind: PhotoKind, car?: string) => void
  onMotorcycle: (src: string, car: string, vehicle: PickedVehicle) => void
}) {
  return (
    <div className="grid gap-4">
      <label className="grid min-h-72 cursor-pointer place-items-center rounded-2xl border border-dashed border-[#22E6FF]/40 p-6 text-center">
        <span>
          <span className="block font-heading text-3xl">Drop a phone photo</span>
          <span className="mt-2 block text-sm text-muted-foreground">
            JPEG, PNG, WebP, or HEIC under 12 MB. It is resized on this device before it uploads.
          </span>
          <span className="mt-4 block text-sm">{busy ? "Preparing…" : "Tap to choose"}</span>
        </span>
        <input
          className="sr-only"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) onFile(file)
          }}
        />
      </label>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <SampleButton label="Catalog stand-in" src="/samples/ram-side.jpg" onClick={() => onSample("/samples/ram-side.jpg", "exterior")} />
        <SampleButton label="Cabin stand-in" src="/samples/ram-cabin.jpg" onClick={() => onSample("/samples/ram-cabin.jpg", "interior")} />
        <SampleButton label="Exterior stand-in" src="/samples/sedan.jpg" onClick={() => onSample("/samples/sedan.jpg", "exterior")} />
        <SampleButton label="Another exterior stand-in" src="/samples/porsche.jpg" onClick={() => onSample("/samples/porsche.jpg", "exterior")} />
        <SampleButton label="Golf GTI cabin" src="/samples/golf-gti-interior.jpg" onClick={() => onSample("/samples/golf-gti-interior.jpg", "interior", "Volkswagen Golf V GTI")} />
        <SampleButton
          label="Yamaha MT-07 stand-in"
          src="/samples/motorcycle-mt07.jpg"
          onClick={() => onMotorcycle("/samples/motorcycle-mt07.jpg", "Yamaha MT-07", { year: null, make: "Yamaha", model: "MT-07", class: "motorcycle", listed: true })}
        />
        <SampleButton
          label="2008 YZF-R1 stand-in"
          src="/samples/motorcycle-r1.jpg"
          onClick={() => onMotorcycle("/samples/motorcycle-r1.jpg", "2008 Yamaha YZF-R1", { year: 2008, make: "Yamaha", model: "YZF-R1", class: "motorcycle", listed: true })}
        />
      </div>
            <p className="text-xs text-muted-foreground">
            These tiles are stand-in photos, not renders of a part. The catalog shot and the cabin do not show a readable make. The two exterior stand-ins are not identified as a model. The Golf GTI cabin is a Volkswagen Golf V GTI Pirelli interior by Berlin tommy, CC BY-SA 4.0, via Wikimedia Commons, recompressed for this app. The motorcycle photos match Wikimedia Commons files: a yellow Yamaha MT-07 by Trougnouf (CC BY 4.0) and a 2008 YZF-R1 by PekePON (CC BY-SA 3.0 and GFDL).
      </p>
    </div>
  )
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
