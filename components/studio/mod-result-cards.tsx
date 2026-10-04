import { ExternalLink, TriangleAlert } from "lucide-react"
import type { ReactNode } from "react"
import { PartThumb } from "@/components/studio/part-illustration"
import type { Product, RenderOptions } from "@/lib/catalog"

type ResultMod = { product: Product; options: RenderOptions }

export function ModResultCards({
  mods,
  appliedProductIds,
  failedProductId,
}: {
  mods: ResultMod[]
  appliedProductIds: Set<string>
  failedProductId: string | null
}) {
  if (!mods.length) return null
  return (
    <section aria-labelledby="render-mods-heading" className="grid gap-2">
      <h2 id="render-mods-heading" className="font-heading text-2xl text-white">Mods on this render</h2>
      <div className="grid grid-cols-2 gap-2">
        {mods.map(({ product, options }) => {
          const applied = appliedProductIds.has(product.id)
          const failed = failedProductId === product.id
          const shopUrl = product.affiliateUrl || product.sourceUrl
          return (
            <article key={product.id} className={`min-w-0 overflow-hidden rounded-2xl border bg-card ${applied ? "border-primary/60" : failed ? "border-red-400/70 opacity-80" : "border-white/15 opacity-70"}`}>
              <div className="relative">
                <PartThumb item={product} className={`aspect-[4/3] w-full ${failed ? "grayscale" : ""}`} />
                <span className={`absolute left-2 top-2 rounded-full px-2 py-1 text-[11px] font-semibold ${applied ? "bg-primary text-black" : failed ? "bg-red-500 text-white" : "bg-black/80 text-white"}`}>
                  {applied ? "Applied" : failed ? "Didn't apply" : "Not applied"}
                </span>
              </div>
              <div className="grid gap-2 p-3">
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium uppercase tracking-wide text-[#22E6FF]">{product.brand}</p>
                  <h3 className="line-clamp-2 font-heading text-lg leading-tight text-white">{product.model}</h3>
                </div>
                {failed ? <p className="flex items-start gap-1.5 text-xs text-red-200"><TriangleAlert className="mt-0.5 size-3.5 shrink-0" />This mod didn&apos;t apply to the photo.</p> : null}
                <div className="flex flex-wrap gap-1.5">
                  {options.finish ? <Chip>{options.finish}</Chip> : null}
                  {options.size ? <Chip>{options.size}</Chip> : null}
                  {product.priceNote ? <Chip>{product.priceNote}</Chip> : null}
                </div>
                {shopUrl ? <a href={shopUrl} target="_blank" rel="noreferrer sponsored" className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-medium text-primary underline underline-offset-4">Shop <ExternalLink className="size-3.5" /></a> : null}
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}

function Chip({ children }: { children: ReactNode }) {
  return <span className="max-w-full truncate rounded-full border border-white/20 px-2 py-1 text-[11px] text-white/80">{children}</span>
}
