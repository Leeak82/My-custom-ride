"use client"

import { catalog, normalizeOptions, productTitle, type CategoryId, type Product, type RenderOptions } from "@/lib/catalog"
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
}: {
  category: CategoryId
  onCategory: (id: CategoryId) => void
  product: Product | null
  onProduct: (product: Product) => void
  options: RenderOptions
  onOptions: (options: RenderOptions) => void
  kind: "exterior" | "interior"
  allowed?: string[]
}) {
  const categories = catalog.categories.filter((item) => {
    if (item.kind !== kind) return false
    if (!allowed?.length) return true
    return allowed.includes(item.id)
  })
  const products = catalog.products.filter((item) => item.category === category)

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
      <div className="grid min-h-0 flex-1 gap-2 overflow-y-auto pr-1">
        {products.map((item) => {
          const selected = product?.id === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onProduct(item)
                onOptions(normalizeOptions(item))
              }}
              className={cn(
                "rounded-xl border p-3 text-left transition",
                selected ? "border-primary bg-primary/10" : "border-border hover:bg-muted",
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs tracking-wide text-muted-foreground uppercase">{item.brand}</div>
                  <div className="font-medium">{item.model}</div>
                </div>
                {item.phase === 2 ? <Badge variant="outline">Early</Badge> : null}
                {item.hex ? (
                  <span className="mt-1 size-4 shrink-0 rounded-full border" style={{ background: item.hex }} />
                ) : null}
              </div>
              <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{item.about}</p>
              {item.priceNote ? <p className="mt-2 text-xs text-muted-foreground">{item.priceNote}</p> : null}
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
      <p className="shrink-0 text-xs text-muted-foreground">
        Fitment is not checked. Confirm bolt pattern, offset, and center bore before you buy.
      </p>
    </div>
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
