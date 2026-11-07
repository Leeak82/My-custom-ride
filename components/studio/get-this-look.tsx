"use client"

import { useState, type ChangeEvent } from "react"
import { MapPin, Phone } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { AFFILIATE_DISCLOSURE } from "@/lib/affiliates"
import { getProduct, productTitle } from "@/lib/catalog"
import type { RenderDTO } from "@/lib/dto"
import { shortPrice } from "@/lib/part-copy"
import { lookTitle } from "@/lib/studio-layout"
import { InfoTip } from "@/components/studio/part-card"
import { PartThumb } from "@/components/studio/part-illustration"
import { ShopPanel } from "@/components/studio/shop-panel"
import { phoneHref } from "@/lib/shops/geo"
import { quoteProblem, quoteSuccess, quoteTarget, quoteZip, type QuoteFields, type QuoteShop } from "@/lib/quote-flow"
import { customerQuoteStatus } from "@/lib/quote-status"
import { trackClient } from "@/lib/track-client"

export function GetThisLook({
  render,
  mods,
  carLabel,
  city,
  zip,
  onZip,
  onCity,
  kind,
  selected,
  onSelect,
  defaultName = "",
  defaultEmail = "",
}: {
  render: RenderDTO | null
  mods: Array<{ productId?: string; label: string; option?: string; shopItemId?: string; fromShop?: string }>
  carLabel: string
  city?: string
  zip: string
  onZip: (zip: string) => void
  onCity?: (city: string) => void
  kind: string
  selected: QuoteShop | null
  onSelect: (shop: QuoteShop | null) => void
  defaultName?: string
  defaultEmail?: string
}) {
  if (!render) {
    return (
      <p id="studio-quote" className="text-sm text-muted-foreground">
        Render your build to see where to buy the parts and to request a quote.
      </p>
    )
  }

  const headline = lookTitle(mods)
  const primary = render.links[0]
  return (
    <div className="grid gap-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs tracking-[0.16em] text-muted-foreground uppercase">Your parts</p>
          <h3 className="font-heading text-2xl">{headline}</h3>
        </div>
        <InfoTip label="Price note" text={render.priceNote || "Prices are on the retailer site. A quote is a separate request."} />
      </div>
      <ul className="grid gap-3">
        {mods.map((mod) => {
          const product = mod.productId ? getProduct(mod.productId) : null
          const price = product ? shortPrice(product) : null
          return (
            <li key={`${mod.productId}-${mod.option}`} className="overflow-hidden rounded-2xl border">
              {product ? (
                <>
                  <PartThumb item={product} label={productTitle(product)} className="aspect-[4/3] w-full" />
                  <div className="grid gap-1 px-3 py-3">
                    <span className="text-[11px] tracking-wide text-muted-foreground uppercase">{product.brand}</span>
                    <span className="font-medium">{product.code ? `${product.code} ${product.model}` : product.model}</span>
                    {mod.option ? <span className="text-sm text-muted-foreground">{mod.option}</span> : null}
                    {price ? <span className="text-sm">{price}</span> : null}
                    {mod.fromShop ? <span className="text-xs text-muted-foreground">From {mod.fromShop}</span> : null}
                  </div>
                </>
              ) : (
                <div className="px-3 py-3 text-sm font-medium">{mod.label}</div>
              )}
            </li>
          )
        })}
      </ul>
      {primary ? (
        <div className="grid gap-3">
          <a
            href={primary.href}
            target="_blank"
            rel="noreferrer sponsored"
            className="inline-flex h-12 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
            onClick={() => trackClient("buy_link_clicked", { part: render.productId, retailer: primary.retailer })}
          >
            Buy
          </a>
          <div className="flex flex-wrap gap-2" aria-label="Retailers">
            {render.links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                target="_blank"
                rel="noreferrer sponsored"
                className="inline-flex h-8 items-center rounded-full border px-2.5 text-xs font-medium"
                onClick={() => trackClient("buy_link_clicked", { part: render.productId, retailer: link.retailer })}
              >
                {link.retailer}
              </a>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{AFFILIATE_DISCLOSURE}</p>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <span className="rounded-full border px-2.5 py-1 text-xs">Shop install</span>
          <InfoTip label="Window tint" text="Window tint is installed by a local shop. Request a quote and they can price the job." />
        </div>
      )}
      <ShopPanel zip={zip} onZip={onZip} onCity={onCity} kind={kind} selected={selected} onSelect={onSelect}>
        {selected ? (
          <QuoteForm
            key={selected.id}
            render={render}
            mods={mods}
            shop={selected}
            carLabel={carLabel}
            city={city}
            searchZip={zip}
            defaultName={defaultName}
            defaultEmail={defaultEmail}
          />
        ) : null}
      </ShopPanel>
    </div>
  )
}

function QuoteForm({
  render,
  mods,
  shop,
  carLabel,
  city,
  searchZip,
  defaultName,
  defaultEmail,
}: {
  render: RenderDTO
  mods: Array<{ productId?: string; label: string; option?: string; shopItemId?: string; fromShop?: string }>
  shop: QuoteShop
  carLabel: string
  city?: string
  searchZip: string
  defaultName: string
  defaultEmail: string
}) {
  const knownZip = quoteZip(searchZip)
  const [fields, setFields] = useState<QuoteFields>({ name: defaultName, email: defaultEmail, phone: "", zip: knownZip, car: carLabel })
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle")
  const [result, setResult] = useState<{ title: string; note: string } | null>(null)
  const [leadId, setLeadId] = useState("")
  const [quoteView, setQuoteView] = useState<{ status: string; quote: { notes: string; eta: string; priceLabel?: string } | null } | null>(null)
  const [error, setError] = useState("")
  const [prefilled, setPrefilled] = useState({ name: defaultName, email: defaultEmail, zip: knownZip, car: carLabel })
  // The account loads after the first paint: fill blanks once it arrives, without overwriting typing.
  if (prefilled.name !== defaultName || prefilled.email !== defaultEmail || prefilled.zip !== knownZip || prefilled.car !== carLabel) {
    setPrefilled({ name: defaultName, email: defaultEmail, zip: knownZip, car: carLabel })
    setFields((current) => ({
      name: current.name || defaultName,
      email: current.email || defaultEmail,
      phone: current.phone,
      zip: current.zip || knownZip,
      car: current.car || carLabel,
    }))
  }
  const problem = quoteProblem(shop, fields)
  const set = (key: keyof QuoteFields) => (event: ChangeEvent<HTMLInputElement>) => {
    setFields((current) => ({ ...current, [key]: event.target.value }))
    if (status === "error") setStatus("idle")
  }

  async function send() {
    if (problem || status === "sending") return
    setStatus("sending")
    setError("")
    try {
      const response = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...fields, renderId: render.id, ...quoteTarget(shop), city: city || undefined, mods }),
      })
      const body = await response.json().catch(() => ({}))
      if (!response.ok) {
        setStatus("error")
        setError(body.error?.message || "Couldn't send that. Try again.")
        return
      }
      setResult({ title: quoteSuccess(shop.name, Boolean(body.delivered)), note: body.delivered ? "" : body.notice || "" })
      setStatus("sent")
      if (typeof body.lead?.id === "string") {
        setLeadId(body.lead.id)
        const statusResponse = await fetch(`/api/leads/${body.lead.id}`)
        const statusBody = await statusResponse.json().catch(() => null)
        if (statusResponse.ok && statusBody?.quote) setQuoteView(statusBody.quote)
      }
    } catch {
      setStatus("error")
      setError("No connection. Try again.")
    }
  }

  if (status === "sent" && result) {
    const call = shop.phone ? phoneHref(shop.phone) : ""
    return (
      <div role="status" className="grid gap-2 rounded-xl border border-[#C6FF00] bg-[#C6FF00]/10 p-3">
        <p className="font-heading text-lg leading-tight tracking-wide break-words text-[#C6FF00] uppercase">{result.title}</p>
        {result.note ? <p className="text-xs text-muted-foreground">{result.note}</p> : null}
        {quoteView ? <p className="text-sm">{customerQuoteStatus(quoteView).label}{quoteView.quote ? ` · ${quoteView.quote.priceLabel} · ${quoteView.quote.eta}` : ""}</p> : null}
        {quoteView?.quote?.notes ? <p className="text-xs text-muted-foreground">{quoteView.quote.notes}</p> : null}
        {leadId ? (
          <button
            type="button"
            className="min-h-11 text-left text-sm underline"
            onClick={() => {
              void fetch(`/api/leads/${leadId}`)
                .then((response) => response.json())
                .then((body) => {
                  if (body?.quote) setQuoteView(body.quote)
                })
            }}
          >
            Refresh quote status
          </button>
        ) : null}
        {call || shop.mapsUrl ? (
          <div className="flex gap-2">
            {call ? <a href={call} className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/15 px-3 text-sm"><Phone className="size-4" aria-hidden />Call</a> : null}
            {shop.mapsUrl ? <a href={shop.mapsUrl} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/15 px-3 text-sm"><MapPin className="size-4 text-[#22E6FF]" aria-hidden />Map</a> : null}
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <form
      id="studio-quote"
      className="grid gap-2.5 scroll-mt-4 border-t border-white/10 pt-3"
      onSubmit={(event) => {
        event.preventDefault()
        void send()
      }}
    >
      <p className="truncate text-xs text-muted-foreground">To <span className="text-foreground">{shop.name}</span></p>
      <div className="grid grid-cols-2 gap-2">
        <Input aria-label="Name" name="name" placeholder="Name" autoComplete="name" className="h-11" value={fields.name} onChange={set("name")} />
        <Input aria-label="Phone" name="phone" type="tel" placeholder="Phone" autoComplete="tel" inputMode="tel" className="h-11" value={fields.phone} onChange={set("phone")} />
      </div>
      <Input aria-label="Email" name="email" type="email" placeholder="Email" autoComplete="email" className="h-11" value={fields.email} onChange={set("email")} />
      <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2">
        <Input aria-label="ZIP" name="zip" placeholder="ZIP" autoComplete="postal-code" maxLength={10} className="h-11" value={fields.zip} onChange={set("zip")} />
        <Input aria-label="Car" name="car" placeholder="Car" className="h-11" value={fields.car} onChange={set("car")} />
      </div>
      <Button type="submit" className="h-12 text-base font-semibold" disabled={Boolean(problem) || status === "sending"}>
        {status === "sending" ? "Sending…" : "Get a quote"}
      </Button>
      {status === "error" ? (
        <p role="alert" className="text-center text-xs font-medium text-red-400">{error}</p>
      ) : problem ? (
        <p aria-live="polite" className="text-center text-xs text-[#22E6FF]">{problem}</p>
      ) : null}
      <p className="text-center text-[11px] text-muted-foreground">A quote is not a charge.</p>
    </form>
  )
}
