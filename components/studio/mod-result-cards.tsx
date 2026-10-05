"use client"

import { productTitle, type Product, type RenderOptions } from "@/lib/catalog"
import { productPhotoUrl } from "@/lib/catalog-photo"
import type { RenderDTO } from "@/lib/dto"

export type FailedMod = { id: string; productId: string; label: string; message: string; options: RenderOptions; skipped?: boolean }

type BuildItem = { product: Product; options: RenderOptions }

export function ModResultCards({ build, applied, failed, limit }: { build: BuildItem[]; applied: RenderDTO[]; failed: FailedMod[]; limit: number }) {
  const shown = build.filter((item) => !item.product.shopItemId).slice(0, limit)
  const failedByProduct = new Map(failed.map((item) => [item.productId, item]))
  const appliedIds = new Set(applied.map((item) => item.productId))
  const appliedCount = Math.min(shown.length, shown.filter((item) => appliedIds.has(item.product.id)).length)
  return <section className="grid gap-3" aria-label="Mod results">
    <div className="flex items-center justify-between">
      <h3 className="font-heading text-lg text-white">Build results</h3>
      <span className="rounded-full border border-[#00E5FF]/50 bg-[#00E5FF]/10 px-3 py-1 text-xs font-semibold text-[#00E5FF]">{appliedCount} of {shown.length} applied</span>
    </div>
    <div className="grid gap-2 sm:grid-cols-2">
      {shown.map(({ product, options }) => {
        const noted = failedByProduct.get(product.id)
        const skipped = noted?.skipped ? noted : undefined
        const failure = noted && !noted.skipped ? noted : undefined
        const success = appliedIds.has(product.id) && !failure && !skipped
        const chips = [options.finish, options.size, options.film].filter((value): value is string => Boolean(value))
        const state = success ? "Applied" : failure ? "Didn't apply" : "Not rendered"
        const photo = product.imageUrl?.startsWith("http") || product.imageUrl?.startsWith("/api/") ? product.imageUrl : productPhotoUrl(product.id)
        return <article key={product.id} className="grid grid-cols-[76px_1fr] gap-3 overflow-hidden rounded-2xl border border-white/10 bg-[#111418] p-2 shadow-[0_10px_30px_rgba(0,0,0,.25)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo} alt={`${productTitle(product)} product photo`} className="size-[76px] rounded-xl bg-black object-cover" />
          <div className="min-w-0 py-0.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0"><p className="truncate text-[11px] uppercase tracking-wide text-white/55">{product.brand}</p><p className="truncate text-sm font-semibold text-white">{product.model}</p></div>
              <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold ${success ? "bg-[#C6FF00]/15 text-[#C6FF00]" : failure ? "bg-rose-500/15 text-rose-300" : "bg-white/10 text-white/60"}`}>{state}</span>
            </div>
            {chips.length ? <div className="mt-2 flex flex-wrap gap-1">{chips.map((chip) => <span key={chip} className="rounded-full border border-white/15 px-2 py-0.5 text-[10px] text-white/70">{chip}</span>)}</div> : null}
            {options.hex ? <div className="mt-1 flex items-center gap-1.5 text-[10px] text-white/70"><span className="size-3 rounded-full border border-white/30" style={{ backgroundColor: options.hex }} />{colorName(options.hex)}</div> : null}
            {failure ? <p className="mt-2 text-xs leading-snug text-rose-200/80">{failure.message}</p> : null}
            {!success && !failure ? <p className="mt-2 text-xs leading-snug text-white/50">{skipped ? skipped.message : "Not reached in this render."}</p> : null}
          </div>
        </article>
      })}
    </div>
  </section>
}

function colorName(hex: string) {
  const known: Record<string, string> = { "#000000": "Black", "#ffffff": "White", "#c8102e": "Red", "#e10600": "Red", "#f5d000": "Yellow", "#7fd4ff": "Ice blue" }
  return known[hex.toLowerCase()] ?? "Custom color"
}
