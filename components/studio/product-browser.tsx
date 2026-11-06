"use client"

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react"
import { InfoTip, PartOptionRow } from "@/components/studio/part-card"
import { fitStatusChip } from "@/lib/part-copy"
import { brandsForSection, caliperFinishHex, catalog, interiorSection, normalizeOptions, productMatchesVehicle, productTitle, showWheelFitCopy, type CategoryId, type InteriorSection, type Product, type RenderOptions, type VehicleQuery } from "@/lib/catalog"
import { offersForCategory } from "@/lib/mod-offers"
import { compatibilityFlag } from "@/lib/compatibility"
import { catalogWheelFit, fitmentBadge, fitSortRank, offeredWheelSizes, preferredFitSize, wontFitYour } from "@/lib/fitment/badge"
import { selectionBlock } from "@/lib/fitment/selection"
import type { FitmentBadge, FitmentSpec } from "@/lib/fitment/types"
import { AudioFitPanel } from "@/components/studio/audio-fit"
import { PartThumb } from "@/components/studio/part-illustration"
import { applyOffers, matchOffer, applyOffer } from "@/lib/feeds/apply"
import type { FeedOffer } from "@/lib/feeds/types"
import type { ShopMenu } from "@/lib/shop-inventory"
import { cn } from "@/lib/utils"
import { clampLogoTransformToBounds, logoQuadFromTransform, normalizeLogoPlacement, normalizeLogoTransform, startingLogoTransform } from "@/lib/logo-placement"
import { previewLogoCardLayout } from "@/lib/logo-preview"

type OptionsUpdate = RenderOptions | ((current: RenderOptions) => RenderOptions)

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
  photoUrl = null,
  signedIn = false,
  fleetAllowed = false,
  onSignIn,
}: {
  category: CategoryId
  onCategory: (id: CategoryId) => void
  product: Product | null
  onProduct: (product: Product) => void
  options: RenderOptions
  onOptions: (options: OptionsUpdate, product?: Product) => void
  kind: "exterior" | "interior"
  allowed?: string[]
  showCarousel?: boolean
  vehicle?: VehicleQuery | null
  spec?: FitmentSpec | null
  focusSection?: InteriorSection | null
  pickedIds?: string[]
  shopMenu?: ShopMenu | null
  photoUrl?: string | null
  signedIn?: boolean
  fleetAllowed?: boolean
  onSignIn?: () => void
}) {
  void kind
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
    const rank = (item: Product) => fitSortRank(fitmentBadge({ productId: item.id, size: probeSize(item, spec), spec: spec ?? null, wheel: catalogWheelFit(item) })?.status)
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
    if (size) onOptions(normalizeOptions(product, { ...options, size }), product)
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
            disabled={item.id === "fleet" && !fleetAllowed}
            onClick={() => { if (item.id !== "fleet" || fleetAllowed) onCategory(item.id) }}
            className={cn(
              "min-h-11 shrink-0 rounded-full px-3 text-sm",
              item.id === category ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
            )}
          >
            {item.label}{item.id === "fleet" && !fleetAllowed ? " · Plan" : ""}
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
                onOptions(normalizeOptions(item), item)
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
              onOptions(normalizeOptions(item), item)
            }}
          />
        ) : null}
        {listed.map((item) => {
          const selected = product?.id === item.id || pickedIds.includes(item.id)
          const badge = wheelOrTireBadge(item, selected ? options.size : probeSize(item, spec), spec, unlisted, audience)
          const block = selectionBlock(item, vehicle, spec ?? null, selected ? options.size : probeSize(item, spec))
          const blocked = Boolean(block) || (item.category === "fleet" && !fleetAllowed)
          const fitted = item.category === "wheels" ? preferredFitSize(item.id, item.sizes ?? [], spec ?? null) : undefined
          const flag = compatibilityFlag(item, vehicle)
          const shopHit = !item.shopOwned ? shopMenu?.byProductId[item.id] : null
          const extras = [
            selected ? "Selected" : "",
            fitted && !blocked ? fitted : "",
            item.shopOwned && item.shopName ? `From ${item.shopName}` : "",
            item.shopOwned && item.shopInStock === false ? "Out of stock" : "",
            shopHit ? (shopHit.inStock ? `At ${shopMenu?.shopName ?? "shop"}` : "Out of stock") : "",
            block || (badge?.status === "wont" ? wontFitYour(vehicle?.make, vehicle?.model) : shortFit(badge)),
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
                disabled={blocked}
                onSelect={() => {
                  if (blocked) return
                  const next = normalizeOptions(item)
                  const size = item.category === "wheels" ? preferredFitSize(item.id, item.sizes ?? [], spec ?? null) : undefined
                  onProduct(item)
                  onOptions(size ? { ...next, size } : next, item)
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
      {product?.category === "fleet" && !fleetAllowed ? <p className="rounded-xl border p-3 text-sm text-muted-foreground">Fleet logo renders require a plan.</p> : product?.category === "fleet" ? <FleetFields options={options} onOptions={onOptions} photoUrl={photoUrl} signedIn={signedIn} onSignIn={onSignIn} /> : null}
      {audience === "motorcycle" || (showWheelFitCopy(category) && !unlisted) ? (
        <div className="flex shrink-0 items-center gap-2">
          <span className="rounded-full border border-border px-2.5 py-1 text-xs">Fitment: estimate</span>
          <InfoTip
            label="Fitment estimate"
            text={
              audience === "motorcycle"
                ? "Motorcycle edits use the same plan as a car. Live wheel fitment does not cover motorcycles, so bolt-pattern badges stay hidden."
                : [spec?.note, "Fits means bolt pattern, center bore, diameter, width, and offset are all known and in range. Anything else stays unverified. A shop still confirms the install. Tire sizes in the list are not a tire for sale here."]
                    .filter(Boolean)
                    .join(" ")
            }
          />
        </div>
      ) : null}
      {audience !== "motorcycle" && showWheelFitCopy(category) && !unlisted ? <TireSizeList spec={spec} /> : null}
      {audience !== "motorcycle" && showWheelFitCopy(category) && !unlisted && product ? (
        <FitmentCheckList badge={fitmentBadge({ productId: product.id, size: options.size || product.sizes?.[0], spec: spec ?? null, wheel: catalogWheelFit(product) })} />
      ) : null}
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
  onOptions: (options: RenderOptions, product?: Product) => void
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
            if (selectionBlock(item, vehicle, spec ?? null, probeSize(item, spec))) return
            const next = normalizeOptions(item)
            const size = item.category === "wheels" ? preferredFitSize(item.id, item.sizes ?? [], spec ?? null) : undefined
            onProduct(item)
            onOptions(size ? { ...next, size } : next, item)
          }}
        />
      ))}
    </div>
  )
}

function FleetFields({
  options,
  onOptions,
  photoUrl,
  signedIn,
  onSignIn,
}: {
  options: RenderOptions
  onOptions: (options: OptionsUpdate, product?: Product) => void
  photoUrl: string | null
  signedIn: boolean
  onSignIn?: () => void
}) {
  const [note, setNote] = useState("")
  const preview = options.logoId ? `/api/logo?id=${encodeURIComponent(options.logoId)}` : null
  const [photoSize, setPhotoSize] = useState({ width: 4, height: 3 })
  const [markSize, setMarkSize] = useState({ width: 1, height: 1 })
  const [displayRect, setDisplayRect] = useState({ left: 0, top: 0, width: 1, height: 1 })
  const previewRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ distance: number; scale: number } | null>(null)
  async function upload(file: File) {
    setNote("")
    if (file.size > 5 * 1024 * 1024) {
      setNote("Keep the logo under 5 MB.")
      return
    }
    const body = new FormData()
    body.set("file", file)
    const response = await fetch("/api/logo", { method: "POST", body })
    const payload = await response.json()
    if (!response.ok) {
      setNote(payload.error?.message || "Logo upload failed")
      return
    }
    onOptions((current) => ({ ...current, logoId: payload.id }))
    setNote("Logo uploaded. We will place this file on the vehicle.")
  }
  const placement = normalizeLogoPlacement(options.placement)
  const transform = normalizeLogoTransform(options.logoPlacement, placement)
  const cleanLines = [options.company, options.phone, options.website].filter((line): line is string => Boolean(line))
  const logoSize = useMemo(() => previewLogoCardLayout(markSize.width, markSize.height, cleanLines.length), [markSize.width, markSize.height, cleanLines.length])
  const previewQuad = logoQuadFromTransform(transform, logoSize.width, logoSize.height, photoSize.width, photoSize.height)
  const center = previewQuad.reduce((sum, point) => ({ x: sum.x + point[0] / 4, y: sum.y + point[1] / 4 }), { x: 0, y: 0 })
  const fittedRect = () => {
    const host = previewRef.current
    if (!host) return null
    const hostRatio = host.clientWidth / host.clientHeight
    const photoRatio = photoSize.width / photoSize.height
    const width = hostRatio > photoRatio ? host.clientHeight * photoRatio : host.clientWidth
    const height = width / photoRatio
    return { left: (host.clientWidth - width) / 2, top: (host.clientHeight - height) / 2, width, height }
  }
  useEffect(() => {
    if (!preview || !photoUrl) return
    const host = previewRef.current
    if (!host) return
    const sync = () => {
      const hostRatio = host.clientWidth / host.clientHeight
      const photoRatio = photoSize.width / photoSize.height
      const width = hostRatio > photoRatio ? host.clientHeight * photoRatio : host.clientWidth
      const height = width / photoRatio
      setDisplayRect({ left: (host.clientWidth - width) / 2, top: (host.clientHeight - height) / 2, width, height })
    }
    const observer = new ResizeObserver(sync)
    observer.observe(host)
    return () => observer.disconnect()
  }, [preview, photoUrl, photoSize.width, photoSize.height])
  const updateGesture = (event: ReactPointerEvent) => {
    const previous = pointers.current.get(event.pointerId)
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const points = [...pointers.current.values()]
    if (points.length >= 2) {
      const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y)
      if (!pinch.current) pinch.current = { distance, scale: transform.scale }
      const scale = Math.min(1.4, Math.max(0.6, pinch.current.scale * distance / Math.max(1, pinch.current.distance)))
      onOptions((current) => ({ ...current, logoScale: scale, logoPlacement: { ...normalizeLogoTransform(current.logoPlacement, current.placement), scale } }))
    } else if (previous) {
      const rect = fittedRect()
      if (!rect) return
      onOptions((current) => { const value = normalizeLogoTransform(current.logoPlacement, current.placement); const moved = clampLogoTransformToBounds({ ...value, x: value.x + (event.clientX - previous.x) / rect.width, y: value.y + (event.clientY - previous.y) / rect.height }, logoSize.width, logoSize.height, photoSize.width, photoSize.height); return { ...current, logoPlacement: moved } })
    }
  }
  const endGesture = (event: ReactPointerEvent) => { pointers.current.delete(event.pointerId); if (pointers.current.size < 2) pinch.current = null }
  const remove = () => {
    onOptions((current) => ({ ...current, logoId: undefined }))
    setNote("")
  }
  return (
    <fieldset className="grid shrink-0 gap-3 border-t pt-3">
      <legend className="text-sm">Fleet logo</legend>
      {!signedIn ? (
        <button type="button" className="grid min-h-40 place-items-center rounded-2xl border border-dashed border-[#00E5FF]/70 bg-[#00E5FF]/5 p-6 text-center" onClick={onSignIn}>
          <span><strong className="block text-base text-white">Sign in to add your logo</strong><span className="mt-1 block text-xs text-muted-foreground">Logo files are saved securely to your account.</span></span>
        </button>
      ) : <label className="grid min-h-40 cursor-pointer place-items-center rounded-2xl border border-dashed border-[#C6FF00]/70 bg-[#C6FF00]/5 p-6 text-center transition hover:bg-[#C6FF00]/10" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); const file = event.dataTransfer.files[0]; if (file) void upload(file) }}>
        <span><strong className="block text-base text-white">{preview ? "Replace logo" : "Add your logo"}</strong><span className="mt-1 block text-xs text-muted-foreground">Tap to pick or drag and drop · PNG, JPEG, WebP or SVG · 5 MB max</span></span>
        <input ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml,.png,.jpg,.jpeg,.webp,.svg"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) void upload(file)
          }}
        />
      </label>}
      {preview && photoUrl ? <div ref={previewRef} className="relative aspect-[4/3] overflow-hidden rounded-2xl border bg-black touch-none" aria-label="Logo placement preview" onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY }) }} onPointerMove={updateGesture} onPointerUp={endGesture} onPointerCancel={endGesture}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photoUrl} alt="Your vehicle with logo preview" className="size-full object-contain" draggable={false} onLoad={(event) => setPhotoSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} />
        <div className="absolute" style={{ left: displayRect.left + center.x * displayRect.width, top: displayRect.top + center.y * displayRect.height, width: 0.28 * transform.scale * displayRect.width, aspectRatio: `${logoSize.width} / ${logoSize.height}`, transform: "translate(-50%, -50%)", transformOrigin: "center" }}>
          <svg className="absolute inset-0 size-full overflow-visible opacity-[.82]" viewBox={`0 0 ${logoSize.width} ${logoSize.height}`} aria-hidden>
            <image href={preview} x={(logoSize.width - markSize.width) / 2} y="8" width={markSize.width} height={markSize.height} />
            {cleanLines.map((line, index) => <text key={`${index}-${line}`} x={logoSize.width / 2} y={markSize.height + 16 + 36 + index * 50} textAnchor="middle" fill="#f4efe6" stroke="#111" strokeWidth="2" paintOrder="stroke" fontFamily="Arial, Helvetica, sans-serif" fontSize="42" fontWeight="700">{line}</text>)}
          </svg>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt="" className="invisible absolute size-px" onLoad={(event) => { const w = event.currentTarget.naturalWidth; const h = event.currentTarget.naturalHeight; const ratio = 720 / Math.max(w, h); const markW = Math.round(w * ratio); const markH = Math.round(h * ratio); setMarkSize({ width: markW, height: markH }) }} />
          <span className="absolute -right-[22px] -bottom-[22px] grid size-11 place-items-center rounded-full border border-[#C6FF00] bg-black/80 text-[#C6FF00]" aria-hidden>↘</span>
        </div>
      </div> : null}
      {preview ? <div className="flex gap-2"><button type="button" className="min-h-11 rounded-full border px-3 py-1.5 text-xs" onClick={() => fileRef.current?.click()}>Replace</button><button type="button" className="min-h-11 rounded-full border px-3 py-1.5 text-xs text-destructive" onClick={remove}>Remove</button></div> : null}
      <div className="grid gap-1 text-sm">
        <span>Placement</span>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Logo placement">
          {[{ id: "driver_door", label: "Driver door" }, { id: "passenger_door", label: "Passenger door" }, { id: "tailgate", label: "Tailgate" }, { id: "hood", label: "Hood" }].map((item) => (
            <button key={item.id} type="button" aria-pressed={placement === item.id} className="min-h-11 rounded-full border px-3 py-1.5 text-xs aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground" onClick={() => { const next = startingLogoTransform(item.id, transform.scale); onOptions({ ...options, placement: item.id, logoPlacement: next }) }}>
              {item.label}
            </button>
          ))}
        </div>
      </div>
      <label className="grid gap-1 text-sm">
        Logo size <span className="text-xs text-muted-foreground">{Math.round((options.logoScale ?? 1) * 100)}%</span>
        <input type="range" min="60" max="140" step="5" value={Math.round(transform.scale * 100)} onChange={(event) => { const scale = Number(event.target.value) / 100; onOptions({ ...options, logoScale: scale, logoPlacement: { ...transform, scale } }) }} />
      </label>
      <fieldset className="grid gap-3 rounded-xl border p-3"><legend className="px-1 text-sm font-medium">Add text (optional)</legend><label className="grid gap-1 text-sm">
        Company <span className="text-xs text-muted-foreground">Optional</span>
        <input className="h-11 rounded-lg border bg-background px-3" maxLength={48} value={options.company || ""} onChange={(event) => onOptions({ ...options, company: event.target.value })} />
      </label>
      <label className="grid gap-1 text-sm">
        Phone <span className="text-xs text-muted-foreground">Optional</span>
        <input className="h-11 rounded-lg border bg-background px-3" maxLength={24} value={options.phone || ""} onChange={(event) => onOptions({ ...options, phone: event.target.value })} />
      </label>
      <label className="grid gap-1 text-sm">
        Website <span className="text-xs text-muted-foreground">Optional</span>
        <input className="h-11 rounded-lg border bg-background px-3" maxLength={48} value={options.website || ""} onChange={(event) => onOptions({ ...options, website: event.target.value })} />
      </label></fieldset>
      {note ? <p className="text-xs text-muted-foreground" role="status">{note}</p> : null}
    </fieldset>
  )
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

function shortFit(badge: { status: FitmentBadge["status"] } | null) {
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
  return fitmentBadge({ productId: item.id, size, spec: spec ?? null, wheel: catalogWheelFit(item) })
}

function badgeClass(status: FitmentBadge["status"]) {
  if (status === "wont") return "text-destructive"
  if (status === "mods" || status === "partial") return "text-[#FFB020]"
  return "text-primary"
}

function FitmentCheckList({ badge }: { badge: FitmentBadge | null }) {
  if (!badge?.checks.length) return null
  return (
    <div className="grid shrink-0 gap-1">
      <span className={badgeClass(badge.status)}>{badge.label}</span>
      <ul className="grid gap-1" aria-label="Fitment checks">
        {badge.checks.map((check) => (
          <li key={check.id} className="text-xs text-muted-foreground">
            {check.state === "pass" ? "Passed" : check.state === "mismatch" ? "Does not match" : "Missing"}: {check.label}
          </li>
        ))}
      </ul>
    </div>
  )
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
