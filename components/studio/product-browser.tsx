"use client"

import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react"
import { ImagePlus, Trash2, Upload } from "lucide-react"
import { InfoTip, PartOptionRow } from "@/components/studio/part-card"
import { fitStatusChip } from "@/lib/part-copy"
import { brandsForSection, caliperFinishHex, catalog, interiorSection, normalizeOptions, productMatchesVehicle, productTitle, showWheelFitCopy, type CategoryId, type InteriorSection, type Product, type RenderOptions, type VehicleQuery } from "@/lib/catalog"
import { offersForCategory } from "@/lib/mod-offers"
import { compatibilityFlag } from "@/lib/compatibility"
import { fitmentBadge, fitSortRank, offeredWheelSizes, preferredFitSize, wontFitYour } from "@/lib/fitment/badge"
import type { FitmentSpec } from "@/lib/fitment/types"
import { AudioFitPanel } from "@/components/studio/audio-fit"
import { PartThumb } from "@/components/studio/part-illustration"
import { applyOffers, matchOffer, applyOffer } from "@/lib/feeds/apply"
import type { FeedOffer } from "@/lib/feeds/types"
import type { ShopMenu } from "@/lib/shop-inventory"
import { cn } from "@/lib/utils"

const INTERIOR_SECTIONS = ["all", "seats", "steering", "ambient", "shifter", "trim", "headliner", "floor", "cargo"] as const
const UPHOLSTERY_SECTIONS = ["all", "seats", "headliner", "floor"] as const

function sectionLabel(item: string) {
  if (item === "all") return "All"
  if (item === "shifter") return "Shift knobs"
  if (item === "headliner") return "Headliner"
  if (item === "floor") return "Floor"
  if (item === "cargo") return "Cargo"
  return item[0].toUpperCase() + item.slice(1)
}

const SWATCH: Record<string, string> = {
  Bronze: "#8C5A32",
  "Race Bronze": "#8C5A32",
  "Satin Bronze": "#8C5A32",
  "Matte Bronze": "#7A5340",
  Gold: "#C6A15B",
  Red: "#E10600",
  Yellow: "#F5D000",
  Silver: "#D5D7DC",
  "Gloss Silver": "#D5D7DC",
  "Championship White": "#F3F1EA",
  "Rally White": "#F4F1E8",
  "Diamond Dark": "#2C2E31",
  "Matte Black": "#1A1A1A",
  "Gloss Black": "#111",
  Black: "#141414",
  "Racing White": "#F5F5F2",
  "Satin Black": "#1C1C1C",
  Anthracite: "#3E4248",
  "Carbon Grey": "#5C6168",
  Tan: "#C4A574",
  "Black with red stitch": "#1A1A1A",
  "Black leather": "#161616",
  "Wood and black": "#8A5A32",
  "Ice blue": "#7fd4ff",
  Amber: "#ffb020",
}

export function swatch(name: string, hex?: string) {
  return hex || SWATCH[name] || "#9a958c"
}

export function ProductBrowser({
  category,
  onCategory,
  product,
  onProduct,
  options,
  onOptions,
  kind,
  allowed,
  showCarousel = true,
  vehicle = null,
  spec = null,
  focusSection = null,
  pickedIds = [],
  shopMenu = null,
  vehiclePhoto,
}: {
  category: CategoryId
  onCategory: (id: CategoryId) => void
  product: Product | null
  onProduct: (product: Product) => void
  options: RenderOptions
  onOptions: (options: RenderOptions) => void
  kind: "exterior" | "interior"
  allowed?: string[]
  showCarousel?: boolean
  vehicle?: VehicleQuery | null
  spec?: FitmentSpec | null
  focusSection?: InteriorSection | null
  pickedIds?: string[]
  shopMenu?: ShopMenu | null
  vehiclePhoto?: string
}) {
  const audience = vehicle?.class === "motorcycle" ? "motorcycle" : "car"
  const unlisted = vehicle?.listed === false
  const categories = catalog.categories.filter((item) => !allowed?.length || allowed.includes(item.id))
  const [section, setSection] = useState<InteriorSection | "all">(focusSection ?? "all")
  const [seenFocus, setSeenFocus] = useState(focusSection)
  if (focusSection && focusSection !== seenFocus) {
    setSeenFocus(focusSection)
    setSection(focusSection)
  }
  const shopExtras = (shopMenu?.extras ?? []).filter((item) => item.category === category)
  const inCategory = [...shopExtras, ...offersForCategory(category, vehicle, section === "all" ? null : section)]
  const sectioned = productsForSection(category, section, inCategory)
  const sectionKey = `${category}:${section}`
  const brands = brandsForSection(sectioned, "all")
  const [brandFilter, setBrandFilter] = useState<{ category: CategoryId; section: string; brand: string }>({
    category,
    section: sectionKey,
    brand: "all",
  })
  if (brandFilter.category !== category || brandFilter.section !== sectionKey) {
    setBrandFilter({ category, section: sectionKey, brand: "all" })
  }
  const branded = brandFilter.brand === "all" ? sectioned : sectioned.filter((item) => item.brand === brandFilter.brand)
  const stockRank = (item: Product) => (item.shopOwned ? 0 : shopMenu?.byProductId[item.id] ? 1 : 2)
  const products = [...branded].sort((a, b) => {
    const stock = stockRank(a) - stockRank(b)
    if (stock) return stock
    if (category !== "wheels") return 0
    const rank = (item: Product) => fitSortRank(fitmentBadge({ productId: item.id, size: probeSize(item, spec), spec: spec ?? null })?.status)
    return rank(a) - rank(b)
  })
  const [feedOffers, setFeedOffers] = useState<FeedOffer[]>([])
  useEffect(() => {
    const controller = new AbortController()
    fetch(`/api/feeds?category=${encodeURIComponent(category)}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return
        const body = (await response.json()) as { offers?: FeedOffer[] }
        if (Array.isArray(body.offers)) setFeedOffers(body.offers)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [category])
  const listed = applyOffers(products, feedOffers)
  const presets = applyOffers(sectioned.slice(0, 14), feedOffers)
  const chosen = product ? applyOffer(product, matchOffer(product, feedOffers)) : null
  useEffect(() => {
    if (!product || product.category !== "wheels" || !product.sizes?.length) return
    if (unlisted || audience !== "car") return
    const offered = offeredWheelSizes(product.id, product.sizes, spec ?? null)
    if (!offered.length || (options.size && offered.includes(options.size))) return
    const size = preferredFitSize(product.id, product.sizes, spec ?? null)
    if (size) onOptions({ ...options, size })
    // Snap a non-fitting size once the vehicle fitment record is known.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product, spec, options.size, unlisted, audience])

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex shrink-0 gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Modification type">
        {categories.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={item.id === category}
            onClick={() => onCategory(item.id)}
            className={cn(
              "min-h-11 shrink-0 rounded-full px-3 text-sm",
              item.id === category ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>
      {unlisted ? (
        <div className="flex shrink-0 items-center gap-2">
          <span className="rounded-full border border-border px-2.5 py-1 text-xs">Hand-entered</span>
          <InfoTip label="Hand-entered vehicle" text="General options are listed. Fitment notes are estimates." />
        </div>
      ) : null}
      {category === "interior" || category === "upholstery" ? (
        <div className="flex shrink-0 gap-2 overflow-x-auto pb-1" aria-label="Interior section">
          {(category === "interior" ? INTERIOR_SECTIONS : UPHOLSTERY_SECTIONS).map((item) => (
            <FilterChip key={item} active={section === item} onClick={() => setSection(item)}>
              {sectionLabel(item)}
            </FilterChip>
          ))}
        </div>
      ) : null}
      {brands.length > 1 ? (
        <div className="flex shrink-0 gap-2 overflow-x-auto pb-1" aria-label="Brand">
          <FilterChip active={brandFilter.brand === "all"} onClick={() => setBrandFilter({ category, section: sectionKey, brand: "all" })}>
            All ({sectioned.length})
          </FilterChip>
          {brands.map((brand) => (
            <FilterChip
              key={brand}
              active={brandFilter.brand === brand}
              onClick={() => setBrandFilter({ category, section: sectionKey, brand })}
            >
              {brand} ({sectioned.filter((item) => item.brand === brand).length})
            </FilterChip>
          ))}
        </div>
      ) : null}
      {showCarousel ? (
        <div className="flex shrink-0 gap-2 overflow-x-auto pb-1" aria-label="Preset carousel">
          {presets.map((item) => (
            <PresetThumb
              key={item.id}
              item={item}
              selected={product?.id === item.id}
              badge={fitChip(item, probeSize(item, spec), spec, unlisted, audience, vehicle)}
              onSelect={() => {
                onProduct(item)
                onOptions(normalizeOptions(item))
              }}
            />
          ))}
        </div>
      ) : null}
      <div className="grid min-h-0 flex-1 content-start gap-2 overflow-y-auto pr-1">
        {category === "audio" || (category === "interior" && section === "cargo") ? (
          <AudioFitPanel
            vehicle={vehicle}
            product={product}
            onProduct={(item) => {
              onProduct(item)
              onOptions(normalizeOptions(item))
            }}
          />
        ) : null}
        {listed.map((item) => {
          const selected = product?.id === item.id || pickedIds.includes(item.id)
          const badge = wheelOrTireBadge(item, selected ? options.size : probeSize(item, spec), spec, unlisted, audience)
          const blocked = item.category === "wheels" && !unlisted && audience === "car" && Boolean(item.sizes?.length) && offeredWheelSizes(item.id, item.sizes ?? [], spec ?? null).length === 0
          const fitted = item.category === "wheels" ? preferredFitSize(item.id, item.sizes ?? [], spec ?? null) : undefined
          const flag = compatibilityFlag(item, vehicle)
          const shopHit = !item.shopOwned ? shopMenu?.byProductId[item.id] : null
          const extras = [
            selected ? "Selected" : "",
            fitted && !blocked ? fitted : "",
            item.shopOwned && item.shopName ? `From ${item.shopName}` : "",
            item.shopOwned && item.shopInStock === false ? "Out of stock" : "",
            shopHit ? (shopHit.inStock ? `At ${shopMenu?.shopName ?? "shop"}` : "Out of stock") : "",
            badge?.status === "wont" ? wontFitYour(vehicle?.make, vehicle?.model) : shortFit(badge),
          ].filter(Boolean)
          const infoExtra = [
            flag,
            badge?.detail,
            shopHit ? `${shopHit.inStock ? "Available at" : "Out of stock at"} ${shopMenu?.shopName ?? "this shop"}` : "",
          ]
            .filter(Boolean)
            .join(" ")
          return (
            <div key={item.id} data-selected={selected ? "true" : "false"}>
              <PartOptionRow
                item={item}
                selected={selected}
                extras={extras}
                infoExtra={infoExtra}
                onSelect={() => {
                  if (blocked) return
                  const next = normalizeOptions(item)
                  const size = item.category === "wheels" ? preferredFitSize(item.id, item.sizes ?? [], spec ?? null) : undefined
                  onProduct(item)
                  onOptions(size ? { ...next, size } : next)
                }}
              />
            </div>
          )
        })}
      </div>
      {chosen?.affiliateUrl ? (
        <a className="shrink-0 text-sm underline" href={chosen.affiliateUrl} target="_blank" rel="noreferrer">
          View at {chosen.feedRetailer || "retailer"}
        </a>
      ) : null}
      {product && (product.finishes?.length || product.sizes?.length || product.films?.length || product.category === "decal" || product.category === "paint" || product.category === "calipers" || product.category === "underglow" || product.category === "audio" || product.category === "upholstery" || product.stitch) ? (
        <fieldset className="grid shrink-0 gap-3 border-t pt-3">
          <legend className="sr-only">Options for {productTitle(product)}</legend>
          {product.finishes?.length ? (
            <Choice
              label="Finish"
              value={options.finish || product.finishes[0]}
              choices={product.finishes}
              onChange={(finish) =>
                onOptions(
                  product.category === "calipers"
                    ? { ...options, finish, hex: caliperFinishHex(finish, product.hex) }
                    : { ...options, finish },
                )
              }
            />
          ) : null}
          {product.sizes?.length ? (
            product.category === "wheels" && !unlisted && audience === "car" && offeredWheelSizes(product.id, product.sizes, spec ?? null).length === 0 ? (
              <p className="text-sm text-destructive">{wontFitYour(vehicle?.make, vehicle?.model)}</p>
            ) : (
              <label className="grid min-w-0 gap-1 text-sm">
                Size
                <select
                  className="h-11 w-full min-w-0 rounded-lg border bg-background px-3"
                  value={options.size || product.sizes[0]}
                  onChange={(event) => onOptions({ ...options, size: event.target.value })}
                >
                  {(product.category === "wheels" && !unlisted && audience === "car"
                    ? offeredWheelSizes(product.id, product.sizes, spec ?? null)
                    : product.sizes
                  ).map((size) => {
                    const sizeBadge = wheelOrTireBadge(product, size, spec, unlisted, audience)
                    return <option key={size} value={size}>{sizeBadge ? `${size} · ${sizeBadge.label}` : size}</option>
                  })}
                </select>
              </label>
            )
          ) : null}
          {product.films?.length ? (
            <label className="grid min-w-0 gap-1 text-sm">
              Film line
              <select
                className="h-11 w-full min-w-0 rounded-lg border bg-background px-3"
                value={options.film || product.films[0]}
                onChange={(event) => onOptions({ ...options, film: event.target.value })}
              >
                {product.films.map((film) => (
                  <option key={film}>{film}</option>
                ))}
              </select>
            </label>
          ) : null}
          {product.category === "tint" ? (
            <label className="inline-flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={Boolean(options.visor)}
                onChange={(event) => onOptions({ ...options, visor: event.target.checked })}
              />
              Visor strip on the windshield
            </label>
          ) : null}
          {product.category === "paint" && product.id === "paint-custom" ? (
            <>
              <label className="grid gap-1 text-sm">
                Screen color
                <input
                  type="color"
                  aria-label="Screen color"
                  className="h-11 w-full rounded-lg border bg-background"
                  value={options.hex || product.hex || "#6B6E70"}
                  onChange={(event) => onOptions({ ...options, hex: event.target.value })}
                />
              </label>
              <InfoTip label="Screen color" text="No OEM code. This is a screen color, not a formula." />
            </>
          ) : null}
          {product.category === "paint" && product.code ? (
            <div className="flex items-center gap-2">
              <span className="rounded-full border border-border px-2.5 py-1 text-xs">Code {product.code}</span>
              <InfoTip label={`Code ${product.code}`} text="The swatch is a screen color, not the formula." />
            </div>
          ) : null}
          {product.stitch ? (
            <>
              <label className="grid gap-1 text-sm">
                Stitch color
                <input
                  type="color"
                  aria-label="Stitch color"
                  className="h-11 w-full rounded-lg border bg-background"
                  value={options.hex || "#C8102E"}
                  onChange={(event) => onOptions({ ...options, hex: event.target.value })}
                />
              </label>
              <InfoTip label="Stitch color" text="Screen color, not a brand color name." />
            </>
          ) : null}
          {product.category === "calipers" && product.id === "caliper-custom" ? (
            <>
              <label className="grid gap-1 text-sm">
                Caliper color
                <input
                  type="color"
                  aria-label="Caliper color"
                  className="h-11 w-full rounded-lg border bg-background"
                  value={options.hex || product.hex || "#E10600"}
                  onChange={(event) => onOptions({ ...options, hex: event.target.value })}
                />
              </label>
              <InfoTip label="Caliper color" text="Screen color. G2 lists a custom kit at $129.99. Their FAQ says a color-code match is $99.99 plus shipping. This hex is not that kit." />
            </>
          ) : null}
          {product.category === "calipers" && product.id === "caliper-brembo-style" ? (
            <div className="flex items-center gap-2">
              <span className="rounded-full border border-border px-2.5 py-1 text-xs">Screen swatch</span>
              <InfoTip label="Brembo-style gold" text="Screen swatch for a Brembo-style gold. It is not a Brembo part. G2's own Gold is a separate $84 color, and G2 says that Gold is not a Brembo match." />
            </div>
          ) : null}
          {product.category === "calipers" && product.id === "g2-caliper-paint" && options.finish === "Gold" ? (
            <div className="flex items-center gap-2">
              <span className="rounded-full border border-border px-2.5 py-1 text-xs">G2 Gold</span>
              <InfoTip label="G2 Gold" text="G2 Gold is a standard kit color. G2 says it does not match Brembo gold." />
            </div>
          ) : null}
          {product.category === "calipers" && product.id !== "mgp-caliper-covers" ? (
            <div className="grid gap-2">
              <span className="text-sm">Brand decal</span>
              <div className="flex flex-wrap gap-2">
                {["None", "Brembo", "Wilwood", "StopTech"].map((name) => {
                  const pressed = name === "None" ? !options.text : options.text === name
                  return (
                    <button
                      key={name}
                      type="button"
                      aria-pressed={pressed}
                      className={cn(
                        "min-h-11 rounded-full border px-3 text-sm",
                        pressed ? "border-primary" : "border-border",
                      )}
                      onClick={() => onOptions({ ...options, text: name === "None" ? "" : name })}
                    >
                      {name}
                    </button>
                  )
                })}
              </div>
              <label className="grid gap-1 text-sm">
                Decal text
                <input
                  maxLength={16}
                  aria-label="Caliper decal"
                  className="h-11 w-full min-w-0 rounded-lg border bg-background px-3"
                  value={options.text || ""}
                  placeholder="Optional word"
                  onChange={(event) => onOptions({ ...options, text: event.target.value })}
                />
              </label>
              <InfoTip label="Brand decal" text="Preview lettering only. Painting a word does not make the caliper that brand." />
            </div>
          ) : null}
          {(product.category === "audio" || product.category === "upholstery") && product.sourceUrl ? (
            <a className="text-sm underline" href={product.sourceUrl} target="_blank" rel="noreferrer">
              {product.brand} page
            </a>
          ) : null}
          {product.category === "calipers" && product.sourceUrl ? (
            <a className="text-sm underline" href={product.sourceUrl} target="_blank" rel="noreferrer">
              {product.id === "mgp-caliper-covers"
                ? "MGP price chart"
                : product.id === "g2-caliper-paint"
                  ? "G2 product page"
                  : "G2 custom color page"}
            </a>
          ) : null}
          {product.category === "underglow" ? (
            <>
              <label className="grid gap-1 text-sm">
                Glow color
                <input
                  type="color"
                  aria-label="Underglow color"
                  className="h-11 w-full rounded-lg border bg-background"
                  value={options.hex || product.hex || "#7C3AED"}
                  onChange={(event) => onOptions({ ...options, hex: event.target.value })}
                />
              </label>
              <InfoTip label="Glow color" text="RGB screen color for the preview, not a controller profile." />
              <Choice
                label="Intensity"
                value={(options.intensity || "medium").slice(0, 1).toUpperCase() + (options.intensity || "medium").slice(1)}
                choices={["Low", "Medium", "High"]}
                onChange={(value) =>
                  onOptions({
                    ...options,
                    intensity: value.toLowerCase() as RenderOptions["intensity"],
                  })
                }
              />
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  aria-label="Night mode"
                  checked={Boolean(options.night)}
                  onChange={(event) => onOptions({ ...options, night: event.target.checked })}
                />
                Night mode
              </label>
              <div className="flex items-center gap-2">
                <span className="rounded-full border border-border px-2.5 py-1 text-xs">Night mode</span>
                <InfoTip label="Night mode" text="Night mode darkens the scene to dusk and keeps the car the same. Underglow laws vary by state." />
              </div>
              {product.sourceUrl ? (
                <a className="text-sm underline" href={product.sourceUrl} target="_blank" rel="noreferrer">
                  {product.brand} kit page
                </a>
              ) : null}
            </>
          ) : null}
          {product.category === "decal" ? (
            <>
              <label className="grid gap-1 text-sm">
                Decal color
                <input
                  type="color"
                  aria-label="Decal color"
                  className="h-11 w-full rounded-lg border bg-background"
                  value={options.hex || product.hex || "#C8102E"}
                  onChange={(event) => onOptions({ ...options, hex: event.target.value })}
                />
              </label>
              <label className="grid gap-1 text-sm">
                Text
                <input
                  maxLength={32}
                  aria-label="Decal text"
                  className="h-11 w-full min-w-0 rounded-lg border bg-background px-3"
                  value={options.text || ""}
                  placeholder="Optional lettering"
                  onChange={(event) => onOptions({ ...options, text: event.target.value })}
                />
              </label>
            </>
          ) : null}
        </fieldset>
      ) : null}
      {product?.category === "fleet" ? <FleetFields options={options} onOptions={onOptions} vehiclePhoto={vehiclePhoto} /> : null}
      {audience === "motorcycle" || (showWheelFitCopy(category) && !unlisted) ? (
        <div className="flex shrink-0 items-center gap-2">
          <span className="rounded-full border border-border px-2.5 py-1 text-xs">Fitment: estimate</span>
          <InfoTip
            label="Fitment estimate"
            text={
              audience === "motorcycle"
                ? "Motorcycle edits use the same plan as a car. Live wheel fitment does not cover motorcycles, so bolt-pattern badges stay hidden."
                : [spec?.note, "Wheel and tire badges use the fitment record for the confirmed vehicle. They show before you render. Fits still means the shop should confirm offset and that this size is drilled for the car. Tire sizes in the list are not a tire for sale here."]
                    .filter(Boolean)
                    .join(" ")
            }
          />
        </div>
      ) : null}
      {audience !== "motorcycle" && showWheelFitCopy(category) && !unlisted ? <TireSizeList spec={spec} /> : null}
    </div>
  )
}

export function PresetStrip({
  category,
  product,
  onProduct,
  onOptions,
  vehicle = null,
  spec = null,
}: {
  category: CategoryId
  product: Product | null
  onProduct: (product: Product) => void
  onOptions: (options: RenderOptions) => void
  vehicle?: VehicleQuery | null
  spec?: FitmentSpec | null
}) {
  const products = catalog.products.filter((item) => item.category === category && productMatchesVehicle(item, vehicle)).slice(0, 16)
  if (!products.length) return null
  return (
    <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Presets on this photo">
      {products.map((item) => (
        <PresetThumb
          key={item.id}
          item={item}
          selected={product?.id === item.id}
          badge={fitChip(item, probeSize(item, spec), spec, vehicle?.listed === false, vehicle?.class === "motorcycle" ? "motorcycle" : "car", vehicle)}
          onSelect={() => {
            const blocked = item.category === "wheels" && vehicle?.listed !== false && vehicle?.class !== "motorcycle" && Boolean(item.sizes?.length) && offeredWheelSizes(item.id, item.sizes ?? [], spec ?? null).length === 0
            if (blocked) return
            const next = normalizeOptions(item)
            const size = item.category === "wheels" ? preferredFitSize(item.id, item.sizes ?? [], spec ?? null) : undefined
            onProduct(item)
            onOptions(size ? { ...next, size } : next)
          }}
        />
      ))}
    </div>
  )
}

function FleetFields({
  options,
  onOptions,
  vehiclePhoto,
}: {
  options: RenderOptions
  onOptions: (options: RenderOptions) => void
  vehiclePhoto?: string
}) {
  const [note, setNote] = useState("")
  const [preview, setPreview] = useState("")
  const [dragging, setDragging] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  async function upload(file: File) {
    setNote("")
    if (preview.startsWith("blob:")) URL.revokeObjectURL(preview)
    setPreview(URL.createObjectURL(file))
    const body = new FormData()
    body.set("file", file)
    const response = await fetch("/api/logo", { method: "POST", body })
    const payload = await response.json()
    if (!response.ok) {
      setNote(payload.error?.message || "Logo upload failed")
      return
    }
    onOptions({ ...options, logoId: payload.id, logoScale: options.logoScale ?? 100 })
    setNote("Logo ready. Check its placement on the vehicle below.")
  }
  function chooseDropped(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault()
    setDragging(false)
    const file = event.dataTransfer.files?.[0]
    if (file) void upload(file)
  }
  function remove() {
    if (preview.startsWith("blob:")) URL.revokeObjectURL(preview)
    setPreview("")
    setNote("Logo removed.")
    onOptions({ ...options, logoId: undefined })
    if (input.current) input.current.value = ""
  }
  const placement = !options.placement || options.placement === "doors" ? "driver-door" : options.placement
  const logoScale = options.logoScale ?? 100
  return (
    <fieldset className="grid shrink-0 gap-4 border-t border-white/15 pt-4">
      <legend className="font-heading text-xl text-white">Add your logo</legend>
      <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/svg+xml,image/webp,.png,.jpg,.jpeg,.svg,.webp"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) void upload(file)
          }}
        />
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragEnter={(event) => { event.preventDefault(); setDragging(true) }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={() => setDragging(false)}
        onDrop={chooseDropped}
        className={`grid min-h-36 w-full place-items-center rounded-2xl border-2 border-dashed p-4 text-center transition ${dragging ? "border-primary bg-primary/10" : "border-primary/70 bg-white/[0.03]"}`}
      >
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="Uploaded logo" className="max-h-24 max-w-full object-contain" />
        ) : (
          <span className="grid justify-items-center gap-2">
            <span className="grid size-12 place-items-center rounded-full bg-primary text-black"><Upload className="size-6" /></span>
            <strong className="text-base text-white">Tap to upload</strong>
            <span className="text-sm text-white/70">or drag and drop · PNG, JPG, SVG, or WebP</span>
          </span>
        )}
      </button>
      {preview || options.logoId ? (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/25 text-sm text-white" onClick={() => input.current?.click()}><ImagePlus className="size-4" />Replace</button>
          <button type="button" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/25 text-sm text-white" onClick={remove}><Trash2 className="size-4" />Remove</button>
        </div>
      ) : null}
      {preview && vehiclePhoto ? (
        <div className="grid gap-3">
          <div className="relative aspect-[4/3] overflow-hidden rounded-2xl border border-white/15 bg-black">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={vehiclePhoto} alt="Your vehicle with logo preview" className="size-full object-contain" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt="" className="pointer-events-none absolute object-contain drop-shadow-[0_2px_3px_rgba(0,0,0,.7)]" style={previewPlacement(placement, logoScale)} />
            <span className="absolute left-2 top-2 rounded-full bg-black/80 px-2.5 py-1 text-xs font-medium text-white">Live preview</span>
          </div>
          <div className="grid gap-2">
            <span className="text-sm font-medium text-white">Placement</span>
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Logo placement">
              {[["driver-door", "Driver door"], ["passenger-door", "Passenger door"], ["tailgate", "Tailgate"], ["hood", "Hood"]].map(([value, label]) => (
                <button key={value} type="button" aria-pressed={placement === value} className="min-h-11 rounded-full border border-white/25 px-3 text-sm text-white aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-black" onClick={() => onOptions({ ...options, placement: value })}>{label}</button>
              ))}
            </div>
          </div>
          <label className="grid gap-2 text-sm font-medium text-white">
            Logo size <span className="sr-only">{logoScale} percent</span>
            <input type="range" min="60" max="140" step="5" value={logoScale} aria-label="Logo size" className="h-11 w-full accent-[#C6FF00]" onChange={(event) => onOptions({ ...options, logoScale: Number(event.target.value) })} />
          </label>
        </div>
      ) : null}
      <details className="rounded-2xl border border-white/15 bg-white/[0.03]">
        <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-medium text-white">Add text (optional)</summary>
        <div className="grid gap-3 border-t border-white/10 p-4">
          <label className="grid gap-1.5 text-sm font-medium text-white">Business name<input className="h-11 rounded-lg border border-white/25 bg-background px-3 font-normal" maxLength={48} value={options.company || ""} onChange={(event) => onOptions({ ...options, company: event.target.value })} /></label>
          <label className="grid gap-1.5 text-sm font-medium text-white">Phone<input type="tel" className="h-11 rounded-lg border border-white/25 bg-background px-3 font-normal" maxLength={24} value={options.phone || ""} onChange={(event) => onOptions({ ...options, phone: event.target.value })} /></label>
          <label className="grid gap-1.5 text-sm font-medium text-white">Website<input className="h-11 rounded-lg border border-white/25 bg-background px-3 font-normal" maxLength={48} value={options.website || ""} onChange={(event) => onOptions({ ...options, website: event.target.value })} /></label>
        </div>
      </details>
      {note ? <p className="text-xs text-muted-foreground" role="status">{note}</p> : null}
    </fieldset>
  )
}

function previewPlacement(placement: string, scale: number) {
  const size = `${22 * (scale / 100)}%`
  if (placement === "hood") return { width: size, left: "39%", top: "23%" }
  if (placement === "tailgate") return { width: size, left: "64%", top: "42%" }
  if (placement === "passenger-door") return { width: size, left: "53%", top: "43%" }
  return { width: size, left: "29%", top: "43%" }
}

function PresetThumb({
  item,
  selected,
  onSelect,
  badge,
}: {
  item: Product
  selected: boolean
  onSelect: () => void
  badge?: string | null
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn("w-[4.5rem] shrink-0 text-left", selected ? "opacity-100" : "opacity-80")}
    >
      <PartThumb
        item={item}
        className={cn("aspect-square rounded-xl border-2", selected ? "border-primary" : "border-transparent")}
      />
      <span className="mt-1 block truncate text-[11px]">{item.model}</span>
      {badge ? <span className="block truncate text-[10px] text-primary">{badge}</span> : null}
    </button>
  )
}

function probeSize(item: Product, spec: FitmentSpec | null | undefined) {
  if (item.category !== "wheels") return item.sizes?.[0]
  return preferredFitSize(item.id, item.sizes ?? [], spec ?? null) ?? item.sizes?.[0]
}

function fitChip(
  item: Product,
  size: string | null | undefined,
  spec: FitmentSpec | null | undefined,
  unlisted: boolean,
  audience: string,
  vehicle: VehicleQuery | null | undefined,
) {
  const badge = wheelOrTireBadge(item, size, spec, unlisted, audience)
  if (badge?.status === "wont") return wontFitYour(vehicle?.make, vehicle?.model)
  return shortFit(badge)
}

function shortFit(badge: { status: "fits" | "mods" | "wont" } | null) {
  return badge ? fitStatusChip(badge.status) : ""
}

function wheelOrTireBadge(
  item: Product,
  size: string | null | undefined,
  spec: FitmentSpec | null | undefined,
  unlisted: boolean,
  audience: string,
) {
  if (unlisted || audience !== "car" || item.category !== "wheels") return null
  return fitmentBadge({ productId: item.id, size, spec: spec ?? null })
}

function badgeClass(status: "fits" | "mods" | "wont") {
  if (status === "wont") return "text-destructive"
  if (status === "mods") return "text-[#FFB020]"
  return "text-primary"
}

function TireSizeList({ spec }: { spec: FitmentSpec | null | undefined }) {
  const rows = [
    ...(spec?.tireSizes ?? []).map((size) => ({ size, kind: "Factory" })),
    ...(spec?.plusTireSizes ?? []).map((size) => ({ size, kind: "Plus" })),
  ]
  if (!spec || spec.source === "none" || !rows.length) return null
  return (
    <div className="grid shrink-0 gap-1" aria-label="Tire sizes">
      <span className="text-xs text-muted-foreground">Tire sizes</span>
      <ul className="grid gap-1">
        {rows.map((row) => {
          const badge = fitmentBadge({ productId: "tire-size", size: row.size, spec })
          return (
            <li key={`${row.kind}-${row.size}`} className="flex items-baseline justify-between gap-3 text-xs">
              <span>{row.kind} {row.size}</span>
              {badge ? <span className={badgeClass(badge.status)} title={badge.detail}>{badge.label}</span> : null}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function productsForSection(category: CategoryId, section: InteriorSection | "all", inCategory: Product[]) {
  if (section === "all" || (category !== "interior" && category !== "upholstery")) return inCategory
  const rows = inCategory.filter((item) => interiorSection(item) === section)
  return rows.length ? rows : inCategory
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "min-h-11 shrink-0 rounded-full border px-3 text-sm",
        active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background",
      )}
    >
      {children}
    </button>
  )
}

function Choice({
  label,
  value,
  choices,
  onChange,
}: {
  label: string
  value: string
  choices: string[]
  onChange: (value: string) => void
}) {
  return (
    <div className="grid gap-1 text-sm">
      <span>{label}</span>
      <div className="flex flex-wrap gap-2">
        {choices.map((choice) => (
          <button
            key={choice}
            type="button"
            aria-pressed={choice === value}
            onClick={() => onChange(choice)}
            className={cn(
              "inline-flex min-h-11 items-center gap-2 rounded-full border px-3",
              choice === value ? "border-primary" : "border-border",
            )}
          >
            <span className="size-3 rounded-full border" style={{ background: swatch(choice) }} />
            {choice}
          </button>
        ))}
      </div>
    </div>
  )
}
