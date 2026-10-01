"use client"

import { useState, type ReactNode } from "react"
import { catalog, interiorSection, normalizeOptions, productMatchesVehicle, productTitle, type CategoryId, type InteriorSection, type Product, type RenderOptions, type VehicleQuery } from "@/lib/catalog"
import { fitmentBadge } from "@/lib/fitment/badge"
import type { FitmentSpec } from "@/lib/fitment/types"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

const SWATCH: Record<string, string> = {
  Bronze: "#8C5A32",
  "Race Bronze": "#8C5A32",
  "Satin Bronze": "#8C5A32",
  "Matte Bronze": "#7A5340",
  Gold: "#C6A15B",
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
}) {
  const audience = vehicle?.class === "motorcycle" ? "motorcycle" : "car"
  const unlisted = vehicle?.listed === false
  const categories = catalog.categories.filter((item) => {
    if ((item.audience ?? "car") !== audience) return false
    if (item.kind !== kind) return false
    if (!allowed?.length) return true
    return allowed.includes(item.id)
  })
  const inCategory = catalog.products.filter((item) => item.category === category && productMatchesVehicle(item, vehicle))
  const [section, setSection] = useState<InteriorSection | "all">("all")
  const sectioned = category === "interior" && section !== "all"
    ? inCategory.filter((item) => interiorSection(item) === section)
    : inCategory
  const brands = [...new Set(inCategory.map((item) => item.brand))]
  const [brandFilter, setBrandFilter] = useState<{ category: CategoryId; brand: string }>({
    category,
    brand: "all",
  })
  if (brandFilter.category !== category) {
    setBrandFilter({ category, brand: "all" })
  }
  const branded = brandFilter.brand === "all" ? sectioned : sectioned.filter((item) => item.brand === brandFilter.brand)
  const products = branded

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
      <p className="shrink-0 text-sm text-muted-foreground">
        {catalog.categories.find((item) => item.id === category)?.blurb}
      </p>
      {unlisted ? (
        <p className="shrink-0 text-sm text-muted-foreground">
          This year, make, and model were typed in, not chosen from NHTSA. Fitment badges and parts sold for one model stay hidden. The render still uses your photo. One credit still makes two versions.
        </p>
      ) : null}
      {audience === "motorcycle" && !categories.length ? (
        <p className="shrink-0 text-sm text-muted-foreground">Motorcycle parts use an exterior photo. Cabin parts in this catalog are for cars.</p>
      ) : null}
      {category === "interior" ? (
        <div className="flex shrink-0 gap-2 overflow-x-auto pb-1" aria-label="Interior section">
          {(["all", "seats", "steering", "ambient", "shifter", "trim"] as const).map((item) => (
            <FilterChip key={item} active={section === item} onClick={() => setSection(item)}>
              {item === "all" ? "All" : item === "shifter" ? "Shift knobs" : item[0].toUpperCase() + item.slice(1)}
            </FilterChip>
          ))}
        </div>
      ) : null}
      {spec?.note ? <p className="shrink-0 text-xs text-muted-foreground">{spec.note}</p> : null}
      {brands.length > 1 ? (
        <div className="flex shrink-0 gap-2 overflow-x-auto pb-1" aria-label="Brand">
          <FilterChip active={brandFilter.brand === "all"} onClick={() => setBrandFilter({ category, brand: "all" })}>
            All ({inCategory.length})
          </FilterChip>
          {brands.map((brand) => (
            <FilterChip
              key={brand}
              active={brandFilter.brand === brand}
              onClick={() => setBrandFilter({ category, brand })}
            >
              {brand} ({inCategory.filter((item) => item.brand === brand).length})
            </FilterChip>
          ))}
        </div>
      ) : null}
      {showCarousel ? (
        <div className="flex shrink-0 gap-2 overflow-x-auto pb-1" aria-label="Preset carousel">
          {inCategory.slice(0, 14).map((item) => (
            <PresetThumb
              key={item.id}
              item={item}
              selected={product?.id === item.id}
              onSelect={() => {
                onProduct(item)
                onOptions(normalizeOptions(item))
              }}
            />
          ))}
        </div>
      ) : null}
      <div className="grid min-h-0 flex-1 content-start gap-2 overflow-y-auto pr-1">
        {products.length ? null : (
          <p className="text-sm text-muted-foreground">No catalog parts for this vehicle in this category.</p>
        )}
        {products.map((item) => {
          const selected = product?.id === item.id
          const badge = !unlisted && audience === "car" && item.category === "wheels"
            ? fitmentBadge({ productId: item.id, size: selected ? options.size : item.sizes?.[0], spec: spec ?? null })
            : null
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onProduct(item)
                onOptions(normalizeOptions(item))
              }}
              className={cn(
                "rounded-2xl border p-3 text-left transition",
                selected ? "border-primary bg-primary/10 ring-2 ring-primary" : "border-border hover:bg-muted",
              )}
            >
              <div className="flex gap-3">
                <span
                  className="grid size-16 shrink-0 place-items-center rounded-xl border text-[10px] tracking-wide text-black/70 uppercase"
                  style={{ background: item.hex || swatch(item.finishes?.[0] || item.model, item.hex) }}
                >
                  {item.hex ? "" : item.brand.slice(0, 3)}
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] tracking-wide text-muted-foreground uppercase">{item.brand}</div>
                  <div className="truncate font-medium">{item.model}</div>
                  {item.priceNote ? <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{item.priceNote}</p> : null}
                  {badge ? (
                    <p className={`mt-1 text-xs ${badge.status === "wont" ? "text-destructive" : "text-primary"}`} title={badge.detail}>
                      {badge.label}
                    </p>
                  ) : null}
                </div>
                {item.phase === 2 ? <Badge variant="outline">Early</Badge> : null}
              </div>
            </button>
          )
        })}
      </div>
      {product && (product.finishes?.length || product.sizes?.length || product.films?.length) ? (
        <fieldset className="grid shrink-0 gap-3 border-t pt-3">
          <legend className="sr-only">Options for {productTitle(product)}</legend>
          {product.finishes?.length ? (
            <Choice
              label="Finish"
              value={options.finish || product.finishes[0]}
              choices={product.finishes}
              onChange={(finish) => onOptions({ ...options, finish })}
            />
          ) : null}
          {product.sizes?.length ? (
            <label className="grid gap-1 text-sm">
              Size
              <select
                className="h-11 rounded-lg border bg-background px-3"
                value={options.size || product.sizes[0]}
                onChange={(event) => onOptions({ ...options, size: event.target.value })}
              >
                {product.sizes.map((size) => (
                  <option key={size}>{size}</option>
                ))}
              </select>
            </label>
          ) : null}
          {product.films?.length ? (
            <label className="grid gap-1 text-sm">
              Film line
              <select
                className="h-11 rounded-lg border bg-background px-3"
                value={options.film || product.films[0]}
                onChange={(event) => onOptions({ ...options, film: event.target.value })}
              >
                {product.films.map((film) => (
                  <option key={film}>{film}</option>
                ))}
              </select>
            </label>
          ) : null}
        </fieldset>
      ) : null}
      {audience === "motorcycle" ? (
        <p className="shrink-0 text-xs text-muted-foreground">
          Motorcycle edits use the same credit as a car: one credit, two versions. Bolt-pattern badges stay hidden.
        </p>
      ) : unlisted ? null : (
        <p className="shrink-0 text-xs text-muted-foreground">
          Wheel badges use the fitment record for the confirmed vehicle. Fits still means the shop should confirm offset and that this size is drilled for the car.
        </p>
      )}
    </div>
  )
}

export function PresetStrip({
  category,
  product,
  onProduct,
  onOptions,
  vehicle = null,
}: {
  category: CategoryId
  product: Product | null
  onProduct: (product: Product) => void
  onOptions: (options: RenderOptions) => void
  vehicle?: VehicleQuery | null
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
          onSelect={() => {
            onProduct(item)
            onOptions(normalizeOptions(item))
          }}
        />
      ))}
    </div>
  )
}

function PresetThumb({
  item,
  selected,
  onSelect,
}: {
  item: Product
  selected: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn("w-[4.5rem] shrink-0 text-left", selected ? "opacity-100" : "opacity-80")}
    >
      <span
        className={cn(
          "block aspect-square rounded-xl border-2",
          selected ? "border-primary" : "border-transparent",
        )}
        style={{ background: item.hex || swatch(item.finishes?.[0] || item.model, item.hex) }}
      />
      <span className="mt-1 block truncate text-[11px]">{item.model}</span>
    </button>
  )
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
        "min-h-10 shrink-0 rounded-full border px-3 text-sm",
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
              "inline-flex min-h-10 items-center gap-2 rounded-full border px-3",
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
