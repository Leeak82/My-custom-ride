"use client"

import { useState } from "react"
import { Info } from "lucide-react"
import { productTitle, type Product } from "@/lib/catalog"
import { partCaption, partChips, partInfo, shortPrice } from "@/lib/part-copy"
import { PartThumb } from "@/components/studio/part-illustration"
import { cn } from "@/lib/utils"

export function InfoTip({ label, text }: { label: string; text: string }) {
  const [open, setOpen] = useState(false)
  const detail = text.trim()
  if (!detail) return null
  return (
    <span className="relative shrink-0">
      <button
        type="button"
        className="grid size-11 place-items-center rounded-full border border-border"
        aria-expanded={open}
        aria-label={`About ${label}`}
        onClick={() => setOpen((value) => !value)}
      >
        <Info className="size-4" aria-hidden />
      </button>
      {open ? (
        <span className="absolute right-0 bottom-12 z-30 w-56 rounded-xl border border-border bg-[#0c0d0f] p-3 text-xs leading-snug text-foreground shadow-xl">
          {detail}
        </span>
      ) : null}
    </span>
  )
}

export function ChipRow({ chips }: { chips: string[] }) {
  if (!chips.length) return null
  return (
    <span className="mt-1 flex flex-wrap items-center gap-1">
      {chips.map((chip) => (
        <span key={chip} title={chip} className="max-w-[11rem] truncate rounded-full border border-border px-2 py-0.5 text-[11px] leading-4">
          {chip}
        </span>
      ))}
    </span>
  )
}

export function partCardChips(product: Product, extras: string[] = []) {
  const price = shortPrice(product)
  return [...partChips(product), ...(price ? [price] : []), ...extras].filter((chip, index, all) => {
    const key = chip.trim().toLowerCase()
    return key && all.findIndex((item) => item.trim().toLowerCase() === key) === index && chip.trim().split(/\s+/).length <= 6
  })
}

export function PartOptionRow({
  item,
  selected = false,
  onSelect,
  extras = [],
  infoExtra = "",
  disabled = false,
}: {
  item: Product
  selected?: boolean
  onSelect?: () => void
  extras?: string[]
  infoExtra?: string
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const title = productTitle(item)
  const caption = partCaption(item)
  const chips = partCardChips(item, extras)
  const info = [partInfo(item), infoExtra].filter(Boolean).join(" ")
  const body = (
    <>
      <PartThumb item={item} label={title} className="size-16 shrink-0 rounded-xl border border-border" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[11px] tracking-wide text-muted-foreground uppercase">{item.brand}</span>
        <span className="block truncate font-medium">{item.code ? `${item.code} ${item.model}` : item.model}</span>
        {caption ? <span className="mt-1 block truncate text-xs text-muted-foreground">{caption}</span> : null}
        <ChipRow chips={chips} />
      </span>
    </>
  )
  return (
    <div
      className={cn(
        "rounded-2xl border",
        selected ? "border-[#C6FF00] bg-[#C6FF00]/15 ring-2 ring-[#C6FF00]" : "border-border",
        disabled ? "opacity-60" : "",
      )}
    >
      <div className="flex items-start gap-1 p-2">
        {onSelect ? (
          <button type="button" aria-pressed={selected} aria-disabled={disabled} disabled={disabled} onClick={onSelect} className="flex min-w-0 flex-1 gap-3 text-left disabled:cursor-not-allowed">
            {body}
          </button>
        ) : (
          <div className="flex min-w-0 flex-1 gap-3">{body}</div>
        )}
        {info ? (
          <button
            type="button"
            className="grid size-11 shrink-0 place-items-center rounded-full border border-border"
            aria-expanded={open}
            aria-label={`About ${title}`}
            onClick={() => setOpen((value) => !value)}
          >
            <Info className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>
      {open && info ? <p className="border-t border-border px-3 py-2 text-xs leading-snug text-muted-foreground">{info}</p> : null}
    </div>
  )
}
