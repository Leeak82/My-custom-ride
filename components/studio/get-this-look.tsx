"use client"

import { useState, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { AFFILIATE_DISCLOSURE } from "@/lib/affiliates"
import { getProduct, productTitle } from "@/lib/catalog"
import type { RenderDTO } from "@/lib/dto"
import { shortPrice } from "@/lib/part-copy"
import { lookTitle } from "@/lib/studio-layout"
import { InfoTip } from "@/components/studio/part-card"
import { PartThumb } from "@/components/studio/part-illustration"
import { trackClient } from "@/lib/track-client"

export function GetThisLook({
  render,
  mods,
  shopName,
  shopSlug,
  carLabel,
  city,
  defaultZip = "",
  defaultEmail = "",
  children,
}: {
  render: RenderDTO | null
  mods: Array<{ productId?: string; label: string; option?: string; shopItemId?: string; fromShop?: string }>
  shopName?: string
  shopSlug?: string
  carLabel: string
  city?: string
  defaultZip?: string
  defaultEmail?: string
  children?: ReactNode
}) {
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle")
  const [message, setMessage] = useState("")

  async function onSubmit(formData: FormData) {
    if (!render) return
    setStatus("saving")
    const response = await fetch("/api/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: formData.get("name"),
        email: formData.get("email"),
        phone: formData.get("phone"),
        zip: formData.get("zip"),
        car: formData.get("car") || carLabel,
        renderId: render.id,
        shopSlug: shopSlug || undefined,
        city: city || undefined,
        mods,
      }),
    })
    const body = await response.json()
    if (!response.ok) {
      setStatus("error")
      setMessage(body.error?.message || "Could not save that quote request.")
      return
    }
    setStatus("saved")
    setMessage(body.notice || (shopName ? `${shopName} has the preview and your details.` : "Quote request saved."))
  }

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
      <div>
        <p className="text-xs tracking-[0.16em] text-muted-foreground uppercase">Your parts</p>
        <h3 className="font-heading text-2xl">{headline}</h3>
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
      {children}
      <form id="studio-quote" action={onSubmit} className="grid gap-3 scroll-mt-4">
        {shopSlug ? (
          <>
            <div className="grid gap-1.5">
              <Label htmlFor="lead-name">Name</Label>
              <Input id="lead-name" name="name" required autoComplete="name" className="h-11" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="lead-email">Email</Label>
              <Input id="lead-email" name="email" type="email" autoComplete="email" className="h-11" defaultValue={defaultEmail} key={defaultEmail || "email"} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="lead-phone">Phone</Label>
              <Input id="lead-phone" name="phone" type="tel" autoComplete="tel" className="h-11" />
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Pick a shop above to add your name and contact.</p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="lead-zip">ZIP</Label>
            <Input id="lead-zip" name="zip" inputMode="numeric" required autoComplete="postal-code" className="h-11" defaultValue={defaultZip} key={defaultZip || "zip"} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="lead-car">Car</Label>
            <Input id="lead-car" name="car" required defaultValue={carLabel} className="h-11" />
          </div>
        </div>
        <p className="text-xs text-muted-foreground" role="status">
          {status === "idle" ? (shopSlug ? `This quote goes to ${shopName}. A quote is not a charge.` : "Pick a shop, then send your contact details. A quote is not a charge.") : message}
        </p>
      </form>
      <div className="grid gap-3 border-t pt-3">
        <div className="flex items-center gap-2">
          <span className="rounded-full border px-2.5 py-1 text-xs">Price note</span>
          <InfoTip label="Price note" text={render.priceNote || "Prices are on the retailer site. A quote is a separate request."} />
        </div>
        <Button type="submit" form="studio-quote" className="h-11" disabled={status === "saving" || !shopSlug}>
          Get a quote
        </Button>
      </div>
    </div>
  )
}
