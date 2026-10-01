"use client"

import { useId, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { RenderDTO } from "@/lib/dto"
import { lookTitle } from "@/lib/studio-layout"
import { trackClient } from "@/lib/track-client"

export function GetThisLook({
  render,
  mods,
  shopName,
  carLabel,
  city,
}: {
  render: RenderDTO | null
  mods: Array<{ productId: string; label: string; option?: string }>
  shopName?: string
  carLabel: string
  city?: string
}) {
  const formId = useId()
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
        shopSlug: render.shopSlug || undefined,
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
    setMessage(shopName ? `${shopName} has the preview and your details.` : "Quote request saved.")
  }

  if (!render) {
    return <p className="text-sm text-muted-foreground">Render a look and the buy links show up here.</p>
  }

  const headline = lookTitle(mods)
  return (
    <div className="grid gap-5 pb-24">
      <div>
        <p className="text-xs tracking-[0.16em] text-muted-foreground uppercase">Get this look</p>
        <h3 className="font-heading text-2xl">{headline}</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {render.demo
            ? "Demo preview. Links are real search pages with placeholder affiliate IDs."
            : "Affiliate links use the IDs in your environment. Prices on those sites are the live ones."}
        </p>
      </div>
      <ul className="grid gap-2">
        {mods.map((mod) => (
          <li key={`${mod.productId}-${mod.option}`} className="rounded-2xl border px-3 py-3 text-sm">
            <div className="font-medium">{mod.label}</div>
            {mod.option ? (
              <div className="mt-2 flex flex-wrap gap-2">
                {mod.option.split(" · ").map((chip) => (
                  <span key={chip} className="rounded-full border px-2 py-1 text-xs">
                    {chip}
                  </span>
                ))}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {render.links.length ? (
        <div className="grid gap-2">
          {render.links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              target="_blank"
              rel="noreferrer sponsored"
              className="inline-flex min-h-11 items-center justify-between rounded-lg border px-3 text-sm"
              onClick={() => trackClient("buy_link_clicked", { part: render.productId, retailer: link.retailer })}
            >
              <span>Search on {link.retailer}</span>
              {link.placeholder ? <span className="text-xs text-muted-foreground">Placeholder ID</span> : null}
            </a>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Tint is a local install. The quote form is the handoff.</p>
      )}
      <form id={formId} action={onSubmit} className="grid gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="lead-name">Name</Label>
          <Input id="lead-name" name="name" required autoComplete="name" className="h-11" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="lead-email">Email</Label>
          <Input id="lead-email" name="email" type="email" autoComplete="email" className="h-11" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="lead-phone">Phone</Label>
          <Input id="lead-phone" name="phone" type="tel" autoComplete="tel" className="h-11" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="lead-zip">ZIP</Label>
            <Input id="lead-zip" name="zip" inputMode="numeric" required autoComplete="postal-code" className="h-11" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="lead-car">Car</Label>
            <Input id="lead-car" name="car" required defaultValue={carLabel} className="h-11" />
          </div>
        </div>
        <p className="text-xs text-muted-foreground" role="status">
          {status === "idle" ? "Email or phone is enough, plus a ZIP. A quote is not a charge." : message}
        </p>
      </form>
      <div className="sticky bottom-0 -mx-1 border-t bg-background/95 px-1 py-3 backdrop-blur">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[11px] tracking-wide text-muted-foreground uppercase">Parts note</p>
            <p className="text-sm leading-snug">{render.priceNote || "Price is on the retailer, not a quote."}</p>
          </div>
          <Button type="submit" form={formId} className="h-11 shrink-0" disabled={status === "saving"}>
            {shopName ? "Get a quote" : "Continue"}
          </Button>
        </div>
      </div>
    </div>
  )
}
