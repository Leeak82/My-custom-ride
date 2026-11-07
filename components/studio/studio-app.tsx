"use client"

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { X } from "lucide-react"
import { RENDER_STATUS_BANNER_ID, RenderStatusBanner, useRenderStatus } from "@/components/render-status-banner"
import { RENDER_DEGRADED_MESSAGE } from "@/lib/ai/render-status"
import { toast } from "sonner"
import Link from "next/link"
import type { CSSProperties } from "react"
import { audienceOf, getProduct, kindOf, normalizeOptions, optionLabel, productTitle, type CategoryId, type PhotoKind, type Product, type RenderOptions, type VehicleQuery } from "@/lib/catalog"
import type { CreditSnapshot, RenderDTO } from "@/lib/dto"
import { BRAND_TAGLINE, FACEBOOK_PAGE_URL } from "@/lib/brand"
import { Wordmark } from "@/components/brand/wordmark"
import { AccountMenu } from "@/components/shell/account-menu"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { BeforeAfter } from "@/components/studio/before-after"
import { SavePhotoButton } from "@/components/save-photo-button"
import { GetThisLook } from "@/components/studio/get-this-look"
import { prepareUpload } from "@/components/studio/prepare-image"
import { ProductBrowser } from "@/components/studio/product-browser"
import { ModResultCards, type FailedMod } from "@/components/studio/mod-result-cards"
import { stanceRequest } from "@/lib/prompt"
import { PartThumb } from "@/components/studio/part-illustration"
import { groupPhotoUrl } from "@/lib/catalog-photo"
import { RenderProgress } from "@/components/studio/render-progress"
import { RenderSignIn } from "@/components/studio/render-sign-in"
import { VehiclePicker, type PickedVehicle } from "@/components/studio/vehicle-picker"
import { trackClient } from "@/lib/track-client"
import { ShopPanel } from "@/components/studio/shop-panel"
import type { QuoteShop } from "@/lib/quote-flow"
import type { PhotoDetection } from "@/lib/vision/detect"
import { parseVehicleYear } from "@/lib/vehicles/picker-state"
import { readDeviceQuality, type RenderQualityChoice } from "@/lib/render-quality"
import { PickRide } from "@/components/studio/pick-ride"
import { bodyStyleFor, STUDIO_SAMPLES } from "@/lib/vehicles/samples"
import { clampRideYear, type RidePick } from "@/lib/vehicles/popular"
import { compareSource, sliderIdentity } from "@/lib/studio-layout"
import { FREE_THEN_SIGN_IN, GUEST_OFFER } from "@/lib/guest-copy"
import { parseStudioDraft, serializeStudioDraft, STUDIO_DRAFT_KEY } from "@/lib/studio-draft"
import { clockNow, parseStoredRenderJob, RENDER_DEADLINE_MS, RENDER_JOB_KEY, retryableRenderFailure, UNFINISHED_RENDER, type StoredRenderJob } from "@/lib/render-progress"
import { RenderRetryNotice } from "@/components/studio/render-retry-notice"
import { UpgradeCard } from "@/components/studio/upgrade-card"
import { freeRendersLeftLabel, justUsedLastFreeRender, upgradeOfferFor, type UpgradeMoment } from "@/lib/upgrade-offer"
import { buildShopMenu, quoteLines, type InventoryItemDto, type ShopMenu } from "@/lib/shop-inventory"
import { preferredFitSize } from "@/lib/fitment/badge"
import { selectionBlock } from "@/lib/fitment/selection"
import { hidePhotoGuide, PhotoGuide, photoGuideHidden } from "@/components/studio/photo-guide"
import type { FitmentSpec } from "@/lib/fitment/types"
import { modGroupDescription, modGroups, type ModGroup } from "@/lib/mod-offers"
import {
  addedLine,
  confidenceLabel,
  enterReason,
  modsIncludedInRender,
  partChip,
  prefillFromDetection,
  primaryAction,
  MAX_RENDER_MODS,
  STUDIO_STEPS,
  suggestionLine,
  type StudioStep,
  type VehicleGuess,
} from "@/lib/studio-flow"
import { BuildDecision } from "@/components/studio/build-decision"

const sheetClass = "dark h-[86dvh]! max-h-[86dvh]! gap-0 overflow-hidden border border-white/10 bg-[#0c0d0f]! text-foreground shadow-2xl"
const GUEST_RESULT_KEY = "mcr-guest-render"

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
  remixId,
}: {
  initialCategory?: CategoryId
  shop?: ShopTheme | null
  embed?: boolean
  remixId?: string
}) {
  const [step, setStep] = useState<StudioStep>(1)
  const { degraded: renderDegraded, setDegraded } = useRenderStatus()
  const [lockNote, setLockNote] = useState("")
  const [kind, setKind] = useState<PhotoKind>("exterior")
  const [, setCategory] = useState<CategoryId>(initialCategory || "wheels")
  const [build, setBuild] = useState<BuildMod[]>([])
  const [editing, setEditing] = useState<Product | null>(null)
  const [options, setOptions] = useState<RenderOptions>({})
  const optionsRef = useRef<RenderOptions>({})
  useEffect(() => { optionsRef.current = options }, [options])
  const [upload, setUpload] = useState<UploadState | null>(null)
  const [carLabel, setCarLabel] = useState("")
  const [stack, setStack] = useState<RenderDTO[]>([])
  const [active, setActive] = useState<RenderDTO | null>(null)
  const [variants, setVariants] = useState<RenderDTO[]>([])
  const [credits, setCredits] = useState<CreditSnapshot | null>(null)
  const creditsRef = useRef<CreditSnapshot | null>(null)
  const [upgrade, setUpgrade] = useState<UpgradeMoment | null>(null)
  const [busy, setBusy] = useState<"upload" | "render" | null>(null)
  const [error, setError] = useState("")
  const [paywall, setPaywall] = useState<null | "auth" | "pay" | "save">(null)
  const [signedIn, setSignedIn] = useState(false)
  const [accountEmail, setAccountEmail] = useState("")
  const [accountName, setAccountName] = useState("")
  const [sessionReady, setSessionReady] = useState(false)
  const [authMethods, setAuthMethods] = useState({ email: false, google: false })
  const signedInRef = useRef(false)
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
  const [compareOriginal, setCompareOriginal] = useState(true)
  const [pickedShop, setPickedShop] = useState<{ slug: string; name: string } | null>(shop ? { slug: shop.slug, name: shop.name } : null)
  const [quoteTarget, setQuoteTarget] = useState<QuoteShop | null>(null)
  const [shopMenu, setShopMenu] = useState<ShopMenu | null>(null)
  const [renderStartedAt, setRenderStartedAt] = useState<number | null>(null)
  const [renderStage, setRenderStage] = useState("preparing")
  const [renderFailed, setRenderFailed] = useState(false)
  const [renderFailMessage, setRenderFailMessage] = useState("")
  const [renderMod, setRenderMod] = useState({ index: 1, count: 1 })
  const [failedMods, setFailedMods] = useState<FailedMod[]>([])
  const [posting, setPosting] = useState(false)
  const [rateNote, setRateNote] = useState("")
  const [rateSharer, setRateSharer] = useState("")
  const [qualityChoice, setQualityChoice] = useState<RenderQualityChoice | null>(null)
  const detectedQuality = useSyncExternalStore(emptySubscribe, readNavigatorQuality, () => "sd" as const)
  const quality: RenderQualityChoice = resolveShownQuality(qualityChoice, detectedQuality, Boolean(credits?.hd))
  const [shareBuild, setShareBuild] = useState(false)
  const [guideClosed, setGuideClosed] = useState(false)
  const guideStored = useSyncExternalStore(emptySubscribe, photoGuideHidden, () => true)
  const [photoNote, setPhotoNote] = useState("")
  const [rideWait, setRideWait] = useState("")
  const resumeOnce = useRef(false)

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
    if (!remixId) return
    let cancel = false
    void fetch(`/api/builds/${remixId}`)
      .then(async (response) => {
        const body = await response.json()
        if (!response.ok) throw new Error(body.error?.message || "That build is not on this account.")
        if (cancel) return
        const saved = body.build as {
          carLabel: string | null
          upload: { id: string; url: string; kind: PhotoKind; width: number; height: number }
          vehicle: VehicleQuery | null
          parts: { productId: string; options: RenderOptions }[]
        }
        setUpload({
          id: saved.upload.id,
          url: saved.upload.url,
          kind: saved.upload.kind,
          width: saved.upload.width,
          height: saved.upload.height,
        })
        setCarLabel(saved.carLabel || "")
        if (saved.vehicle?.make) {
          setVehicle(saved.vehicle)
          setDraft({
            year: saved.vehicle.year ? String(saved.vehicle.year) : "",
            make: saved.vehicle.make || "",
            model: saved.vehicle.model || "",
            trim: saved.vehicle.trim || "",
          })
        }
        setVehicleConfirmed(true)
        const mods: BuildMod[] = []
        for (const part of saved.parts) {
          const product = getProduct(part.productId)
          if (!product) continue
          mods.push({ product, options: normalizeOptions(product, part.options) })
        }
        setBuild(mods)
        if (mods[0]) {
          setEditing(mods[0].product)
          setOptions(mods[0].options)
          setCategory(mods[0].product.category)
          setKind(kindOf(mods[0].product.category))
        }
        setStep(mods.length ? 3 : 1)
      })
      .catch((error: unknown) => {
        if (!cancel) setError(error instanceof Error ? error.message : "Could not open that build.")
      })
    return () => {
      cancel = true
    }
  }, [remixId])

  useEffect(() => {
    if (remixId) return
    const saved = parseStudioDraft(window.localStorage.getItem(STUDIO_DRAFT_KEY))
    if (!saved) return
    // Restore browser-persisted state after hydration; localStorage is unavailable on the server.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUpload(saved.upload)
    setKind(saved.kind)
    setCarLabel(saved.carLabel)
    setVehicle(saved.vehicle)
    setVehicleConfirmed(saved.vehicleConfirmed)
    setDraft(saved.fields)
    setPhotoNote(saved.photoNote || "")
    const mods: BuildMod[] = []
    for (const part of saved.mods) {
      const product = getProduct(part.productId)
      if (!product) continue
      mods.push({ product, options: part.options })
    }
    setBuild(mods)
    if (mods[0]) {
      setEditing(mods[0].product)
      setOptions(mods[0].options)
      setCategory(mods[0].product.category)
    }
    setStep(saved.step)
  }, [remixId])

  useEffect(() => {
    if (!upload) return
    window.localStorage.setItem(
      STUDIO_DRAFT_KEY,
      serializeStudioDraft({
        step,
        kind,
        upload,
        vehicle,
        vehicleConfirmed,
        fields: draft,
        mods: build.map((item) => ({ productId: item.product.id, options: item.options })),
        carLabel,
        photoNote,
      }),
    )
  }, [step, kind, upload, vehicle, vehicleConfirmed, draft, build, carLabel, photoNote])

  useEffect(() => {
    if (step !== 3) toast.dismiss()
  }, [step])

  useEffect(() => {
    void fetch("/api/session")
      .then((response) => response.json())
      .then(async (body) => {
        const signed = Boolean(body.user?.email)
        signedInRef.current = signed
        setSignedIn(signed)
        setAccountEmail(typeof body.user?.email === "string" ? body.user.email : "")
        setAccountName(typeof body.user?.name === "string" ? body.user.name : "")
        setAuthMethods({
          email: Boolean(body.auth?.email),
          google: Boolean(body.auth?.google),
        })
        creditsRef.current = body.credits
        setCredits(body.credits)
        setSessionReady(true)
        const savedId = window.sessionStorage.getItem(GUEST_RESULT_KEY)
        if (!savedId) return
        const listed = await fetch(`/api/renders?ids=${encodeURIComponent(savedId)}`).then((response) => response.json()).catch(() => null)
        const renders = Array.isArray(listed?.renders) ? (listed.renders as RenderDTO[]) : []
        const render = renders.find((item) => item.id === savedId) ?? renders[0]
        if (!render) return
        if (signed) window.sessionStorage.removeItem(GUEST_RESULT_KEY)
        setActive(render)
        setStack(renders)
        setVariants(renders)
        setUpload((current) =>
          current ?? {
            id: render.uploadId,
            url: render.originalUrl,
            kind: "exterior",
            width: 1024,
            height: 768,
          },
        )
        setVehicleConfirmed(true)
        if (render.carLabel) setCarLabel((current) => current || render.carLabel || "")
        setBuild((current) => {
          if (current.length) return current
          const product = getProduct(render.productId)
          if (!product) return current
          return [{ product, options: normalizeOptions(product, {}) }]
        })
        setStep(4)
      })
      .catch(() => {
        setSessionReady(true)
        setError("Could not load your credit balance.")
      })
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

  useEffect(() => {
    if (!pickedShop) {
      // Clear external inventory when the selected shop is removed.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setShopMenu(null)
      return
    }
    let cancel = false
    void fetch(`/api/shops/inventory?slug=${encodeURIComponent(pickedShop.slug)}`)
      .then(async (response) => {
        if (!response.ok) return null
        return (await response.json()) as { shops?: { name: string; items: InventoryItemDto[] }[] }
      })
      .then((body) => {
        const row = body?.shops?.[0]
        if (!cancel) setShopMenu(row ? buildShopMenu(row.name, row.items) : null)
      })
      .catch(() => {
        if (!cancel) setShopMenu(null)
      })
    return () => {
      cancel = true
    }
  }, [pickedShop])

  const mods = useMemo(
    () =>
      quoteLines({
        rendered: stack.map((item) => ({ productId: item.productId, label: item.label, option: item.optionLabel })),
        build: build.map((item) => ({
          productId: item.product.shopItemId ? "" : item.product.id,
          label: productTitle(item.product),
          option: optionLabel(item.product, item.options),
          shopItemId: item.product.shopItemId,
          shopName: item.product.shopName,
        })),
      }),
    [stack, build],
  )

  async function applySample(src: string) {
    const response = await fetch(src)
    const blob = await response.blob()
    await uploadPhoto(new File([blob], "sample.jpg", { type: blob.type || "image/jpeg" }))
  }

  async function postRide(payload: { year: number; make: string; model: string; trim: string; color: string; class: RidePick["vehicleClass"] }, retry: boolean) {
    const response = await fetch("/api/vehicle-base", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, retry }),
    })
    const body = (await response.json()) as {
      status?: string
      note?: string
      upload?: UploadState
      vehicle?: { year: number | null; make: string; model: string; trim?: string; color?: string; body?: string; class?: "car" | "motorcycle" }
      error?: { message?: string }
    }
    if (!response.ok) throw new Error(body.error?.message || "Could not get that ride.")
    return body
  }

  async function pickRide(ride: RidePick) {
    const year = clampRideYear(ride.year)
    const label = [year, ride.make, ride.model].filter(Boolean).join(" ")
    setBusy("upload")
    setRideWait(label)
    setError("")
    setLockNote("")
    try {
      const payload = {
        year,
        make: ride.make,
        model: ride.model,
        trim: ride.trim || "",
        color: ride.color,
        class: ride.vehicleClass,
      }
      let body = await postRide(payload, true)
      const started = clockNow()
      while (body.status === "pending") {
        if (clockNow() - started > 120_000) throw new Error("That photo is taking too long. Try again.")
        await new Promise((resolve) => setTimeout(resolve, 1500))
        body = await postRide(payload, false)
      }
      if (body.status !== "ready" || !body.upload || !body.vehicle) throw new Error("Could not get that ride.")
      setUpload(body.upload)
      setKind("exterior")
      setStack([])
      setActive(null)
      setVariants([])
      setBuild([])
      setDetection(null)
      setDetecting(false)
      setPhotoNote(body.note || "")
      const nextYear = body.vehicle.year
      const trim = body.vehicle.trim || ""
      setDraft({ year: nextYear ? String(nextYear) : "", make: body.vehicle.make, model: body.vehicle.model, trim })
      setVehicle({
        year: nextYear,
        make: body.vehicle.make,
        model: body.vehicle.model,
        trim,
        body: body.vehicle.body,
        class: body.vehicle.class || ride.vehicleClass,
        listed: true,
      })
      setCarLabel([body.vehicle.color, nextYear, body.vehicle.make, body.vehicle.model, trim].filter(Boolean).join(" "))
      setVehicleConfirmed(true)
      setStep(2)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not get that ride.")
    } finally {
      setRideWait("")
      setBusy(null)
    }
  }

  async function uploadPhoto(file: File) {
    setBusy("upload")
    setRideWait("")
    setError("")
    setPhotoNote("")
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
      })
        .then((result) => (result.ok ? result.json() : null))
        .catch(() => null)
      if (detected?.detection) applyGuess(detected.detection as PhotoDetection, body.upload.kind)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Upload failed")
    } finally {
      setDetecting(false)
      setBusy(null)
    }
  }

  function applyGuess(next: PhotoDetection, uploadKind: PhotoKind) {
    const modelKind = next.source === "openai" || next.kindSource === "model"
    const photoKind = modelKind ? next.kind : uploadKind
    if (modelKind) setKind(photoKind)
    setDetection({ ...next, kind: photoKind, kindSource: modelKind ? "model" : "fallback" })
    setUpload((current) => (current ? { ...current, kind: photoKind, headOn: modelKind && photoKind === "exterior" && next.headOn } : current))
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
    const body = next?.body || detection?.body || vehicle?.body || bodyStyleFor({ model, trim, body: vehicle?.body })
    setDraft({ year: year ? String(year) : "", make, model, trim })
    setVehicle({
      year,
      make,
      model,
      trim,
      body: body === "unknown" ? undefined : body,
      class: vehicleClass,
      listed: next ? next.listed : true,
    })
    setCarLabel([year, make, model, trim].filter(Boolean).join(" "))
    setVehicleConfirmed(true)
    setChangeOpen(false)
    setLockNote("")
  }

  function removeMod(productId: string) {
    setBuild((current) => current.filter((row) => row.product.id !== productId))
    if (editing?.id === productId) setEditing(null)
  }

  function toggleMod(item: Product) {
    const already = build.some((row) => row.product.id === item.id)
    if (already) {
      removeMod(item.id)
      return
    }
    const fitted = item.category === "wheels" ? preferredFitSize(item.id, item.sizes ?? [], spec) : undefined
    const block = selectionBlock(item, vehicle, spec, fitted)
    if (block) {
      toast.error(block, { position: "bottom-center", duration: 2800 })
      return
    }
    const nextOptions = fitted ? { ...normalizeOptions(item), size: fitted } : normalizeOptions(item)
    setBuild((current) => [...current, { product: item, options: nextOptions }])
    setEditing(item)
    setOptions(nextOptions)
    setCategory(item.category)
    setKind(kindOf(item.category))
    trackClient("part_chosen", { category: item.category, part: item.id })
    const chip = partChip({ ...item, finish: nextOptions.finish, size: nextOptions.size, text: nextOptions.text })
    toast.success(addedLine(chip), { position: "bottom-center", duration: 2500 })
    if (!item.id.startsWith("custom-")) setGroup(null)
  }

  function updateOptions(next: RenderOptions | ((current: RenderOptions) => RenderOptions), product?: Product) {
    const target = product ?? editing
    const resolved = typeof next === "function" ? next(optionsRef.current) : next
    const clean = target ? normalizeOptions(target, resolved) : resolved
    optionsRef.current = clean
    setOptions(clean)
    if (target) setBuild((rows) => rows.map((row) => (row.product.id === target.id ? { ...row, options: clean } : row)))
  }

  function rememberJob(job: StoredRenderJob | null) {
    if (!job) window.sessionStorage.removeItem(RENDER_JOB_KEY)
    else window.sessionStorage.setItem(RENDER_JOB_KEY, JSON.stringify(job))
  }

  const applyRenderFailure = useCallback((code: string | undefined, message: string | undefined) => {
    if (code === "provider_unavailable") setDegraded(true)
    setBusy(null)
    setRenderStartedAt(null)
    setRenderStage("preparing")
    if (code === "auth_required") setPaywall("auth")
    if (code === "guest_used" || code === "guest_limited") setPaywall("save")
    if (code === "payment_required" || code === "plan_required") {
      if (code === "payment_required" && upgradeOfferFor(creditsRef.current, "out_of_renders")?.kind === "upgrade") setUpgrade("out_of_renders")
      else setPaywall("pay")
    }
    if (!retryableRenderFailure(code)) {
      setRenderFailed(false)
      setError(message || "Render failed")
      return
    }
    setError("")
    setRenderFailMessage(message || UNFINISHED_RENDER)
    setRenderFailed(true)
  }, [setDegraded])

  async function pollRenderJob(id: string, startedAt: number) {
    while (clockNow() - startedAt < RENDER_DEADLINE_MS) {
      let job: { status?: string; stage?: string; result?: { render?: RenderDTO; variants?: RenderDTO[]; credits?: CreditSnapshot }; error?: string; errorCode?: string } | null = null
      try {
        const response = await fetch(`/api/render-jobs/${id}`, { cache: "no-store" })
        const body = await response.json().catch(() => null)
        const dropped = response.status === 502 || response.status === 504 || (response.status === 503 && (body?.error?.code === "db_retry" || !body?.job))
        if (dropped) {
          setRenderStage("retrying")
          await new Promise((resolve) => setTimeout(resolve, 1500))
          continue
        }
        if (response.status === 404) break
        job = body?.job ?? null
      } catch {
        setRenderStage("retrying")
        job = null
      }
      if (job?.stage) setRenderStage(job.stage)
      if (job?.status === "done" && job.result?.render) return job.result
      if (job?.status === "failed") {
        throw Object.assign(new Error(job.error || UNFINISHED_RENDER), { code: job.errorCode })
      }
      await new Promise((resolve) => setTimeout(resolve, 1500))
    }
    await fetch(`/api/render-jobs/${id}/cancel`, { method: "POST" }).catch(() => undefined)
    throw Object.assign(new Error(UNFINISHED_RENDER), { code: "render_timeout" })
  }

  function showRenderResult(result: { render: RenderDTO; variants?: RenderDTO[]; credits?: CreditSnapshot }, done: RenderDTO[]) {
    if (result.credits) {
      if (justUsedLastFreeRender(creditsRef.current, result.credits)) setUpgrade("last_render")
      creditsRef.current = result.credits
      setCredits(result.credits)
    }
    const pair = (Array.isArray(result.variants) && result.variants.length ? result.variants : [result.render]) as RenderDTO[]
    setVariants(pair)
    const primaryRender = pair[0] ?? result.render
    const next = [...done, primaryRender]
    setActive(primaryRender)
    setStack(next)
    if (!signedInRef.current && typeof window !== "undefined") {
      window.sessionStorage.setItem(GUEST_RESULT_KEY, primaryRender.id)
    }
    return primaryRender.id
  }

  async function renderBuild() {
    if (renderDegraded) {
      setError(RENDER_DEGRADED_MESSAGE)
      return
    }
    if (!upload || !build.length) return
    if (!sessionReady) return
    // A later mod on an existing build may be free (one charged root funds up to MAX_RENDER_MODS).
    // The server decides; if it answers 402 payment_required, applyRenderFailure opens the paywall.
    const eligibleStackParent = Boolean(stack.at(-1)?.id)
    if (signedIn && credits && !credits.unlimited && credits.rendersRemaining <= 0 && !eligibleStackParent) {
      if (upgradeOfferFor(credits, "out_of_renders")?.kind === "upgrade") setUpgrade("out_of_renders")
      else setPaywall("pay")
      return
    }
    const preview = modsIncludedInRender(build)
    if (!preview.length) {
      setError("Add a catalog part to preview this look. Parts from the shop are included on the quote.")
      return
    }
    const fleetWithoutLogo = preview.find((mod) => mod.product.category === "fleet" && !mod.options.logoId)
    if (fleetWithoutLogo) {
      setError("Add a logo before rendering Fleet.")
      return
    }
    const blocked = preview.find((mod) => selectionBlock(mod.product, vehicle, spec, mod.options.size))
    if (blocked) {
      setError(`${selectionBlock(blocked.product, vehicle, spec, blocked.options.size)}. Pick a part this vehicle can use.`)
      return
    }
    setBusy("render")
    setError("")
    setRenderFailed(false)
    setShareUrl("")
    setFailedMods([])
    let parent: string | null = stack.at(-1)?.id ?? null
    const done: RenderDTO[] = [...stack]
    const appliedProductIds = new Set(done.map((item) => item.productId))
    const remaining = preview.filter((mod) => !appliedProductIds.has(mod.product.id))
    const batch = remaining.slice(0, MAX_RENDER_MODS)
    if (!batch.length) {
      setBusy(null)
      return
    }
    const failures: FailedMod[] = []
    const noteFailure = (mod: BuildMod, message?: string, code?: string) => {
      const stance = mod.product.category === "stance" && !stopsTheBuild(code)
      const word = stanceRequest(mod.product, mod.options).direction === "lower" ? "Drop" : "Lift"
      failures.push({
        id: `${mod.product.id}-${failures.length}`,
        productId: mod.product.id,
        options: mod.options,
        label: productTitle(mod.product),
        message: stance ? `${word} didn't apply, not charged. Retry ${word.toLowerCase()}.` : message || "This one wasn't charged.",
      })
      setFailedMods([...failures])
    }
    // A failed ride-height change stops the build: later mods would be drawn on the wrong stance.
    const skipAfterStance = (failedIndex: number, mod: BuildMod) => {
      const word = stanceRequest(mod.product, mod.options).direction === "lower" ? "drop" : "lift"
      for (const later of batch.slice(failedIndex + 1)) {
        failures.push({
          id: `${later.product.id}-${failures.length}`,
          productId: later.product.id,
          options: later.options,
          label: productTitle(later.product),
          message: `Not rendered: ${word} failed first.`,
          skipped: true,
        })
      }
      setFailedMods([...failures])
    }
    setRenderMod({ index: 1, count: batch.length })
    for (const [offset, mod] of batch.entries()) {
      const modStarted = clockNow()
      setRenderStartedAt(modStarted)
      setRenderStage("preparing")
      setRenderMod({ index: offset + 1, count: batch.length })
      const pending = parseStoredRenderJob(window.sessionStorage.getItem(RENDER_JOB_KEY))
      const requestId = pending && !pending.jobId ? pending.requestId : crypto.randomUUID()
      rememberJob({ requestId, startedAt: modStarted })
      try {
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
              ? {
                  year: vehicle.year,
                  make: vehicle.make,
                  model: vehicle.model,
                  trim: vehicle.trim || null,
                  body: vehicle.body || null,
                  class: vehicle.class || null,
                  listed: vehicle.listed !== false,
                }
              : undefined,
            shopSlug: shop?.slug,
            photoKind: kindOf(mod.product.category),
            quality,
            sharePublic: shareBuild,
            clientRequestId: requestId,
          }),
        })
        const body = await response.json().catch(() => null)
        if (!response.ok || !body?.job?.id) {
          const code = body?.error?.code as string | undefined
          const message = body?.error?.message as string | undefined
          if (stopsTheBuild(code)) {
            // payment_required lands here too: applyRenderFailure opens the paywall, so the
            // eligibleStackParent preflight above never hides a real 402 from the server.
            noteFailure(mod, message, code)
            applyRenderFailure(code, message)
            rememberJob(null)
            return
          }
          noteFailure(mod, message, code)
          rememberJob(null)
          if (mod.product.category === "stance") {
            skipAfterStance(offset, mod)
            break
          }
          continue
        }
        rememberJob({ requestId, jobId: body.job.id, startedAt: modStarted })
        const result = await pollRenderJob(body.job.id, modStarted)
        if (!result.render) throw Object.assign(new Error(UNFINISHED_RENDER), { code: "render_timeout" })
        parent = showRenderResult({ render: result.render, variants: result.variants, credits: result.credits }, done)
        done.push(result.render)
      } catch (error) {
        const coded = error as Error & { code?: string }
        const pendingJob = parseStoredRenderJob(window.sessionStorage.getItem(RENDER_JOB_KEY))
        if (pendingJob?.jobId) rememberJob(null)
        if (stopsTheBuild(coded.code)) {
          noteFailure(mod, coded.message, coded.code)
          applyRenderFailure(coded.code, coded.message)
          return
        }
        noteFailure(mod, coded.message, coded.code)
        if (mod.product.category === "stance") {
          skipAfterStance(offset, mod)
          break
        }
      }
    }
    rememberJob(null)
    setBusy(null)
    setRenderStartedAt(null)
    if (failures.length && done.length === stack.length) {
      // Nothing in this batch rendered: show the failure with a Retry button, never a bare screen.
      setRenderFailMessage(failures[0].message)
      setRenderFailed(true)
    }
  }

  useEffect(() => {
    if (resumeOnce.current) return
    resumeOnce.current = true
    const saved = parseStoredRenderJob(window.sessionStorage.getItem(RENDER_JOB_KEY))
    if (!saved?.jobId) return
    const timer = window.setTimeout(() => {
      setStep(4)
      setBusy("render")
      setRenderFailed(false)
      setRenderStartedAt(saved.startedAt)
      void pollRenderJob(saved.jobId!, saved.startedAt)
        .then((result) => {
          if (!result.render) throw Object.assign(new Error(UNFINISHED_RENDER), { code: "render_timeout" })
          showRenderResult({ render: result.render, variants: result.variants, credits: result.credits }, [])
          rememberJob(null)
          setBusy(null)
          setRenderStartedAt(null)
        })
        .catch((error: unknown) => {
          const coded = error as Error & { code?: string }
          applyRenderFailure(coded.code, coded.message)
          rememberJob(null)
        })
    }, 0)
    return () => window.clearTimeout(timer)
    // The saved job id is read once on mount.
  }, [applyRenderFailure])

  async function postRateMyRide() {
    if (!active || posting) return
    setPosting(true)
    setError("")
    try {
      const response = await fetch(`/api/renders/${active.id}/rate`, { method: "POST" })
      const body = await response.json().catch(() => null)
      if (!response.ok || !body?.url) {
        setError(body?.error?.message || "Could not submit this build")
        return
      }
      setRateNote("Sent! We'll post the best builds on our Facebook page.")
      setRateSharer(typeof body.sharer === "string" ? body.sharer : "")
    } finally {
      setPosting(false)
    }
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

  function pickQuoteShop(next: QuoteShop | null) {
    setQuoteTarget(next)
    // Only partner shops have a menu to load. Directory shops just receive the quote target.
    if (next?.partner) setPickedShop({ slug: next.id, name: next.name })
  }
  const selectedQuote = quoteTarget ?? pageQuoteShop(shop)

  function goTo(next: StudioStep) {
    const reason = enterReason(next, flow)
    if (reason && next > step) {
      setLockNote(reason)
      return
    }
    setLockNote("")
    if (next !== 3) toast.dismiss()
    setStep(next)
  }

  function onPrimary() {
    if (primary.disabled) return
    if (step === 4 && (!active || renderFailed)) {
      if (!sessionReady) return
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
  const groups = modGroups(vehicle?.class)

  return (
    <div className="dark flex min-h-0 flex-1 flex-col overflow-hidden bg-background text-foreground" data-studio-step={step} style={shop ? ({ ["--shop" as string]: shop.accent } as CSSProperties) : undefined}>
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
        {embed ? null : sessionReady && signedIn ? (
          <AccountMenu initialUser={{ email: accountEmail, name: accountName || null }} />
        ) : (
          <Link href="/login" className="inline-flex min-h-11 items-center rounded-full border px-3 text-sm">Sign in</Link>
        )}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-3xl px-4 pt-4 pb-6">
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
        {!embed && !shop && step === 1 ? (
          <a href={FACEBOOK_PAGE_URL} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex min-h-11 items-center rounded-full border px-4 text-sm underline-offset-4 hover:underline">Follow My Custom Ride on Facebook ↗</a>
        ) : null}
        <h1 className="mt-4 font-heading text-3xl">{STUDIO_STEPS[step - 1].label}</h1>
        {lockNote ? <p className="mt-2 text-sm text-muted-foreground" role="status">{lockNote}</p> : null}
        {error ? <p className="mt-3 text-sm text-destructive" role="alert">{error}</p> : null}

        {step === 1 ? (
          <div className="mt-3 grid gap-3">
            {signedIn ? null : <p className="text-sm">{FREE_THEN_SIGN_IN}</p>}
            <p className="text-sm text-muted-foreground">A photo of your own vehicle gives the most realistic result.</p>
            <div className="grid grid-cols-2 gap-2">
              <label className="grid h-12 cursor-pointer place-items-center rounded-xl border border-dashed border-[#22E6FF]/40 px-2 text-center">
                <span className="text-sm">{busy === "upload" ? "Preparing…" : "Take a photo"}</span>
                <input className="sr-only" type="file" accept="image/*" capture="environment" onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadPhoto(file) }} />
              </label>
              <label className="grid h-12 cursor-pointer place-items-center rounded-xl border border-dashed border-[#22E6FF]/40 px-2 text-center">
                <span className="text-sm">{busy === "upload" ? "Preparing…" : "Choose from library"}</span>
                <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadPhoto(file) }} />
              </label>
            </div>
            <PickRide busy={busy === "upload"} onPick={(ride) => void pickRide(ride)} />
            {rideWait ? <p className="text-sm" role="status">Getting a clean photo of your {rideWait}…</p> : null}
            {upload ? (
              <div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={upload.url} alt="Your uploaded vehicle" className="h-28 w-full rounded-2xl bg-black object-contain" />
                {photoNote ? <p className="mt-1 text-xs text-muted-foreground">{photoNote}</p> : null}
              </div>
            ) : null}
            {STUDIO_SAMPLES.filter((sample) => sample.src.includes("interior")).map((sample) => (
              <div key={sample.src}>
                <h2 className="text-sm font-medium">Start with the interior</h2>
                <div className="mt-2 max-w-[11rem]">
                  <SampleButton label={sample.label} credit={sample.credit} src={sample.src} onClick={() => void applySample(sample.src)} />
                </div>
              </div>
            ))}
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
                    {detection?.kindSource === "fallback" && kind === "interior" ? "Photo type not checked" : guess.kind === "interior" ? "Interior photo" : "Exterior photo"}
                    {guess.body ? ` · ${guess.body}` : ""}
                    {isShown(guess.color, guess.confidence) ? ` · ${guess.color}` : ""}
                  </p>
                </>
              ) : detecting ? null : photoNote ? (
                <p className="font-heading text-2xl">Your {carLabel || "ride"} is ready.</p>
              ) : (
                <p>We could not tell the vehicle from this photo. Enter it below.</p>
              )}
              {photoNote ? <p className="mt-2 text-sm text-muted-foreground">{photoNote}</p> : null}
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                <Field label="Year" value={draft.year} onChange={(year) => { setDraft((current) => ({ ...current, year })); setVehicleConfirmed(false) }} />
                <Field label="Make" value={draft.make} onChange={(make) => { setDraft((current) => ({ ...current, make })); setVehicleConfirmed(false) }} />
                <Field label="Model" value={draft.model} onChange={(model) => { setDraft((current) => ({ ...current, model })); setVehicleConfirmed(false) }} />
                <Field label="Trim" value={draft.trim} onChange={(trim) => { setDraft((current) => ({ ...current, trim })); setVehicleConfirmed(false) }} />
              </div>
              <div className="mt-4 flex gap-2">
                <Button type="button" className="h-12 flex-1" onClick={() => confirmVehicle()}>Confirm vehicle</Button>
                <Button type="button" variant="outline" className="h-12 flex-1" onClick={() => setChangeOpen(true)}>Change</Button>
              </div>
              {vehicleConfirmed ? (
                <div className="mt-3 grid gap-2">
                  <p className="text-sm" role="status">Vehicle confirmed.</p>
                  <Button type="button" className="h-12 w-full" onClick={() => goTo(3)}>Next</Button>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="mt-4 grid gap-4">
            {carLabel ? <p className="text-sm">{carLabel}</p> : null}
            {photoNote ? <p className="text-xs text-muted-foreground">{photoNote}</p> : null}
            <div>
              <h2 className="text-sm text-muted-foreground">Your build</h2>
              {build.length ? (
                <ul className="mt-2 grid gap-2">
                  {build.map((item) => {
                    const name = partChip({ ...item.product, finish: item.options.finish, size: item.options.size, text: item.options.text })
                    return (
                      <li key={item.product.id} className="flex items-center justify-between gap-3 rounded-xl border px-2 py-2">
                        <span className="flex min-w-0 items-center gap-2">
                          <PartThumb item={item.product} label={name} className="size-12 shrink-0 rounded-lg border" />
                          <span className="truncate text-sm">{name}</span>
                        </span>
                        <button type="button" className="grid size-11 shrink-0 place-items-center rounded-full" aria-label={`Remove ${name}`} onClick={() => removeMod(item.product.id)}>
                          <X className="size-4" />
                        </button>
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <p className="mt-2 text-sm">No mods yet.</p>
              )}
            </div>
            <h2 className="font-heading text-2xl">Choose a mod</h2>
            <div data-mod-picker className="grid grid-cols-2 gap-2">
              {groups.map((item) => {
                const chosen = build.filter((row) => row.product.category === item.category && (!item.section || row.product.section === item.section || row.product.region === item.section))
                const selected = chosen.length > 0
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={selected}
                    aria-label={chosen.length ? `${item.label}, ${chosen.length} added` : item.label}
                    className={`relative flex min-h-36 flex-col justify-end gap-1 overflow-hidden rounded-2xl border p-3 text-left text-white transition hover:border-[#C6FF00]/60 ${selected ? "border-[#C6FF00]" : "border-transparent"}`}
                    onClick={() => { setGroup(item); setCategory(item.category) }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={groupPhotoUrl(item.id)} alt="" className="absolute inset-0 size-full object-cover" />
                    <span className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-black/10" aria-hidden />
                    <span className="relative pr-5 font-heading text-xl">{item.label}</span>
                    <span className="relative text-xs leading-relaxed text-white/80">{modGroupDescription(item)}</span>
                    {chosen.length ? (
                      <span className="absolute top-2 right-2 grid size-6 place-items-center rounded-full bg-[#C6FF00] text-xs font-medium text-black" aria-hidden>
                        {chosen.length}
                      </span>
                    ) : null}
                  </button>
                )
              })}
            </div>
          </div>
        ) : null}

        {step === 4 ? (
          <div className="mt-4 grid gap-3">
            <fieldset className="grid gap-2 rounded-2xl border p-3">
              <legend className="px-1 text-sm">Render quality</legend>
              <div className="flex gap-2" role="group" aria-label="Render quality">
                <button
                  type="button"
                  aria-pressed={quality === "sd"}
                  className="min-h-11 flex-1 rounded-full border px-3 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                  onClick={() => setQualityChoice("sd")}
                >
                  SD
                </button>
                <button
                  type="button"
                  aria-pressed={quality === "hd"}
                  className="min-h-11 flex-1 rounded-full border px-3 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground disabled:opacity-50"
                  disabled={!credits?.hd}
                  onClick={() => setQualityChoice("hd")}
                >
                  HD
                </button>
              </div>
              <p className="text-xs text-muted-foreground">
                {credits?.hd
                  ? "SD is the default on a small device or a slow connection. HD uses the same render credit."
                  : "HD stays on Pro and Business. SD and HD use the same render credit."}
              </p>
              {active && quality === "hd" && active.outputTier === "phone" ? (
                <p className="text-sm" role="status">HD did not finish, so this render was saved as SD.</p>
              ) : null}
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={shareBuild}
                  onChange={(event) => {
                    const next = event.target.checked
                    setShareBuild(next)
                    if (!active) return
                    void fetch(`/api/renders/${active.id}/community`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ share: next }),
                    }).then((response) => {
                      if (!response.ok) setShareBuild(!next)
                    })
                  }}
                />
                Share this build on Trending
              </label>
            </fieldset>
            {busy === "render" && upload && renderStartedAt ? (
              <RenderProgress
                photoUrl={active?.imageUrl || upload.url}
                startedAt={renderStartedAt}
                stage={renderStage}
                modIndex={renderMod.index}
                modCount={renderMod.count}
              />
            ) : active && framed ? (
              <BeforeAfter key={sliderIdentity(active.id, framed.url)} before={framed.url} after={active.imageUrl} beforeLabel={framed.label} />
            ) : upload ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={upload.url} alt="Your uploaded vehicle" className="aspect-[4/3] w-full rounded-2xl bg-black object-contain" />
            ) : null}
            {renderFailed ? (
              <RenderRetryNotice message={renderFailMessage} disabled={busy !== null || !sessionReady || renderDegraded} onRetry={() => void renderBuild()} />
            ) : null}
            {active ? <SavePhotoButton url={active.imageUrl} prefetch /> : null}
            {active && !signedIn ? (
              <Button type="button" variant="outline" className="h-9 w-fit rounded-full px-3 text-sm" onClick={() => setPaywall("save")}>
                Save to garage
              </Button>
            ) : null}
            <ModResultCards build={build} applied={stack} failed={failedMods} limit={MAX_RENDER_MODS} />
            {upload ? <BuildDecision renders={[...stack, ...variants]} uploadId={upload.id} spec={spec} /> : null}
            {build.filter((item) => !item.product.shopItemId).length > MAX_RENDER_MODS ? (
              <p className="text-xs text-muted-foreground">A render includes the first 4 mods.</p>
            ) : null}
            {active ? (
              <div className="grid gap-2">
                <Button type="button" variant="outline" className="h-11" disabled={posting} onClick={() => void postRateMyRide()}>
                  {posting ? "Sending…" : "Submit build to Rate My Ride"}
                </Button>
                {rateNote ? <p className="text-sm" role="status">{rateNote}</p> : null}
                {rateSharer ? (
                  <a className="text-sm text-muted-foreground underline" href={rateSharer} target="_blank" rel="noopener noreferrer">Share on Facebook</a>
                ) : null}
              </div>
            ) : null}
            {variants.length > 1 ? (
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="Pick a version">
                {variants.map((item, index) => (
                  <button key={item.id} type="button" aria-pressed={active?.id === item.id} className="overflow-hidden rounded-xl border text-left aria-pressed:border-primary" onClick={() => setActive(item)}>
                    <RenderVariantThumbnail src={item.imageUrl} />
                    <span className="block px-2 py-1.5 text-sm">Version {index + 1}</span>
                  </button>
                ))}
              </div>
            ) : null}
            {active?.parentRenderId ? (
              <label className="inline-flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" checked={!compareOriginal} onChange={(event) => setCompareOriginal(!event.target.checked)} />
                Compare to the previous step
              </label>
            ) : null}
            {photoNote && !(active?.demo && photoNote.startsWith("AI preview")) ? <p className="text-xs text-muted-foreground">{photoNote}</p> : null}
            {active?.demo ? <p className="text-xs text-muted-foreground">AI preview, actual results vary</p> : null}
            {active ? (
              <ShopPanel
                zip={zip}
                onZip={setZip}
                onCity={setQuoteCity}
                kind={shopKind(editing, vehicle)}
                selected={selectedQuote}
                onSelect={pickQuoteShop}
                onQuote={() => goTo(5)}
              />
            ) : null}
          </div>
        ) : null}

        {step === 5 ? (
          <div className="mt-4 grid gap-4">
            {active ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={active.imageUrl} alt="Your build" className="aspect-[4/3] w-full rounded-2xl bg-black object-contain" />
            ) : null}
            {photoNote && !(active?.demo && photoNote.startsWith("AI preview")) ? <p className="text-xs text-muted-foreground">{photoNote}</p> : null}
            {active?.demo ? <p className="text-xs text-muted-foreground">AI preview, actual results vary</p> : null}
            <GetThisLook
              render={active}
              mods={mods}
              carLabel={carLabel}
              city={quoteCity}
              zip={zip}
              onZip={setZip}
              onCity={setQuoteCity}
              kind={shopKind(editing, vehicle)}
              selected={selectedQuote}
              onSelect={pickQuoteShop}
              defaultName={accountName}
              defaultEmail={accountEmail}
            />
            <div className="flex flex-wrap gap-3 text-sm">
              {active ? <SavePhotoButton url={active.imageUrl} className="w-full" variant="icons" prefetch /> : null}
              {active ? (
                <Button type="button" variant="outline" className="h-9 rounded-full px-3 text-sm" disabled={posting} onClick={() => void postRateMyRide()}>
                  {posting ? "Sending…" : "Submit build to Rate My Ride"}
                </Button>
              ) : null}
              {rateNote ? <p className="w-full text-sm" role="status">{rateNote}</p> : null}
              {rateSharer ? (
                <a className="inline-flex min-h-11 items-center text-sm text-muted-foreground underline" href={rateSharer} target="_blank" rel="noopener noreferrer">Share on Facebook</a>
              ) : null}
              {active && !signedIn ? (
                <Button type="button" variant="outline" className="h-9 rounded-full px-3 text-sm" onClick={() => setPaywall("save")}>
                  Save to garage
                </Button>
              ) : null}
              {credits?.signedIn && active ? <Link href="/dashboard" className="inline-flex min-h-11 items-center underline">Saved to My Garage</Link> : null}
              {shareUrl ? <p className="break-all">Link copied. {shareUrl}</p> : null}
            </div>
          </div>
        ) : null}
      </div>
      </div>

      <RenderStatusBanner degraded={renderDegraded} />
      <div className="studio-actions shrink-0 border-t bg-background p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-3xl gap-2">
          {step > 1 ? (
            <Button type="button" variant="outline" className="h-12 px-4" onClick={() => goTo((step - 1) as StudioStep)}>Back</Button>
          ) : null}
          <Button type="button" className="h-12 flex-1" title={step === 4 && renderDegraded ? RENDER_DEGRADED_MESSAGE : undefined} aria-describedby={step === 4 && renderDegraded ? RENDER_STATUS_BANNER_ID : undefined} disabled={primary.disabled || busy !== null || (step === 4 && renderDegraded) || (step === 4 && (!active || renderFailed) && !sessionReady)} onClick={onPrimary}>
            {busy === "render" ? "Rendering…" : renderFailed && step === 4 ? "Try again" : step === 4 && !signedIn && !active ? GUEST_OFFER : primary.label}
          </Button>
        </div>
        {step === 4 && freeRendersLeftLabel(credits) ? (
          <p data-free-renders-left className="mx-auto mt-2 max-w-3xl text-center text-xs font-bold uppercase tracking-wide text-[#C6FF00]">{freeRendersLeftLabel(credits)}</p>
        ) : null}
        {primary.reason ? <p className="mx-auto mt-2 max-w-3xl text-sm text-muted-foreground" role="status">{primary.reason}</p> : null}
      </div>

      <Sheet open={group !== null} onOpenChange={(open) => setGroup(open ? group : null)}>
        <SheetContent side="bottom" className={sheetClass}>
          <div className="mx-auto mt-2 h-1.5 w-12 shrink-0 rounded-full bg-muted" />
          <SheetHeader className="shrink-0">
            <SheetTitle>{group?.label}</SheetTitle>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[#0c0d0f] px-4 pb-4">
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
                shopMenu={shopMenu}
                photoUrl={active?.imageUrl || upload?.url || null}
                signedIn={signedIn}
                fleetAllowed={Boolean(signedIn && credits?.logo)}
                onSignIn={() => setPaywall("auth")}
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
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#0c0d0f] px-4 pb-28">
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

      {step === 1 && !guideStored && !guideClosed ? (
        <PhotoGuide onGotIt={() => { hidePhotoGuide(); setGuideClosed(true) }} />
      ) : null}
      <RenderSignIn
        open={paywall === "auth" || paywall === "save"}
        purpose={paywall === "save" ? "save" : "start"}
        onOpenChange={(open) => setPaywall(open ? (paywall === "save" ? "save" : "auth") : null)}
        email={authMethods.email}
        google={authMethods.google}
      />
      <Dialog open={upgrade !== null} onOpenChange={(open) => { if (!open) setUpgrade(null) }}>
        <DialogContent className="max-h-[100dvh] w-[calc(100vw-1rem)] max-w-[412px] overflow-y-auto border-0 bg-black p-0 text-white">
          <DialogTitle className="sr-only">Upgrade</DialogTitle>
          {upgrade ? <UpgradeCard moment={upgrade} render={active ?? stack.at(-1) ?? null} onLater={() => setUpgrade(null)} /> : null}
        </DialogContent>
      </Dialog>
      <Dialog open={paywall === "pay"} onOpenChange={(open) => setPaywall(open ? "pay" : null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Choose a plan</DialogTitle>
            <DialogDescription>
              Your free renders are used. Driver is $9.99 a month for 100 renders. Pro is $19.99 for 300, with HD, two versions, and priority. Business is $49 for 1,000, with logo and fleet wraps and commercial use.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            <Link href="/dashboard" className="inline-flex h-11 items-center rounded-lg bg-primary px-4 text-primary-foreground">My Garage</Link>
            <Link href="/pricing" className="inline-flex h-11 items-center rounded-lg border px-4">See plans</Link>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function RenderVariantThumbnail({ src }: { src: string }) {
  const [loaded, setLoaded] = useState(false)
  return (
    <span className="relative block aspect-[4/3] overflow-hidden bg-neutral-700/60">
      {!loaded ? (
        <span aria-hidden className="absolute inset-0 animate-pulse bg-gradient-to-r from-neutral-700 via-neutral-600 to-neutral-700" />
      ) : null}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        onLoad={() => setLoaded(true)}
        onError={() => setLoaded(true)}
        className={`absolute inset-0 size-full object-contain transition-opacity ${loaded ? "opacity-100" : "opacity-0"}`}
      />
    </span>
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

function SampleButton({ label, credit, src, onClick }: { label: string; credit: string; src: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="overflow-hidden rounded-xl border text-left">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" className="h-16 w-full object-cover" />
      <span className="block px-1.5 pt-1 text-[11px] leading-tight">{label}</span>
      <span className="block px-1.5 pb-1.5 text-[10px] leading-tight text-muted-foreground">{credit}</span>
    </button>
  )
}

function emptySubscribe() {
  return () => {}
}

function readNavigatorQuality(): RenderQualityChoice {
  const nav = navigator as Navigator & {
    deviceMemory?: number
    connection?: { effectiveType?: string; saveData?: boolean; downlink?: number }
  }
  return readDeviceQuality(nav)
}

function resolveShownQuality(choice: RenderQualityChoice | null, detected: RenderQualityChoice, hdAllowed: boolean): RenderQualityChoice {
  const picked = choice ?? detected
  if (!hdAllowed && picked === "hd") return "sd"
  return picked
}

function stopsTheBuild(code?: string) {
  return code === "auth_required" || code === "guest_used" || code === "guest_limited" || code === "payment_required" || code === "plan_required" || code === "rate_limited" || code === "missing_upload" || code === "provider_unconfigured" || code === "provider_unavailable" || code === "too_many_mods"
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="grid gap-1 text-sm">
      {label}
      <input className="h-11 rounded-lg border bg-background px-3" value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  )
}

function pageQuoteShop(pageShop?: { slug: string; name: string } | null): QuoteShop | null {
  if (!pageShop || pageShop.slug === "northline") return null
  return { id: pageShop.slug, name: pageShop.name, partner: true }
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
