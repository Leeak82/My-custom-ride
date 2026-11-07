"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { PartThumb } from "@/components/studio/part-illustration"
import { catalog } from "@/lib/catalog"
import { toShopProduct, type InventoryItemDto } from "@/lib/shop-inventory"

type ShopCard = { slug: string; name: string; city: string; zip: string; notifyEmail: string; approvalStatus?: string | null; active?: boolean }

const emptyForm = {
  category: "wheels",
  brand: "",
  model: "",
  finish: "",
  size: "",
  price: "",
  priceMin: "",
  priceMax: "",
  installPrice: "",
  inStock: true,
}

export function InventoryApp({ email }: { email: string }) {
  const [shop, setShop] = useState<ShopCard | null>(null)
  const [items, setItems] = useState<InventoryItemDto[]>([])
  const [ready, setReady] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [attest, setAttest] = useState(false)
  const [photo, setPhoto] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [openForm, setOpenForm] = useState({ name: "", city: "", zip: "", notifyEmail: email })

  async function load() {
    const response = await fetch("/api/shops/mine")
    const body = await response.json()
    if (!response.ok) throw new Error(body.error?.message || "Could not load the shop.")
    setShop(body.shop)
    setItems(body.items ?? [])
  }

  useEffect(() => {
    void load()
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load the shop."))
      .finally(() => setReady(true))
  }, [])

  async function openShop(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError("")
    try {
      const response = await fetch("/api/shops/mine", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(openForm),
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error?.message || "Could not open the shop.")
      setShop(body.shop)
      setItems([])
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not open the shop.")
    } finally {
      setBusy(false)
    }
  }

  async function addPart(event: React.FormEvent) {
    event.preventDefault()
    if (photo && !attest) {
      setError("Confirm you own this photo before uploading it.")
      return
    }
    setBusy(true)
    setError("")
    setNotice("")
    try {
      const response = await fetch("/api/shops/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error?.message || "Could not add that part.")
      let item = body.item as InventoryItemDto
      if (photo) {
        const data = new FormData()
        data.set("file", photo)
        data.set("attest", "yes")
        const uploaded = await fetch(`/api/shops/inventory/${item.id}/photo`, { method: "POST", body: data })
        const uploadedBody = await uploaded.json()
        if (!uploaded.ok) throw new Error(uploadedBody.error?.message || "The part was saved, but the photo was not.")
        item = uploadedBody.item
      }
      setItems((current) => [...current, item].sort((a, b) => a.brand.localeCompare(b.brand)))
      setForm(emptyForm)
      setPhoto(null)
      setAttest(false)
      setAdding(false)
      setNotice("Part added.")
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not add that part.")
    } finally {
      setBusy(false)
    }
  }

  async function toggleStock(item: InventoryItemDto) {
    setError("")
    const response = await fetch(`/api/shops/inventory/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inStock: !item.inStock }),
    })
    const body = await response.json()
    if (!response.ok) {
      setError(body.error?.message || "Could not update stock.")
      return
    }
    setItems((current) => current.map((row) => (row.id === item.id ? body.item : row)))
  }

  async function remove(item: InventoryItemDto) {
    setError("")
    const response = await fetch(`/api/shops/inventory/${item.id}`, { method: "DELETE" })
    const body = await response.json()
    if (!response.ok) {
      setError(body.error?.message || "Could not remove that part.")
      return
    }
    setItems((current) => current.filter((row) => row.id !== item.id))
  }

  async function importCsv(file: File) {
    setBusy(true)
    setError("")
    setNotice("")
    try {
      const data = new FormData()
      data.set("file", file)
      const response = await fetch("/api/shops/inventory/import", { method: "POST", body: data })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error?.message || "Could not import that file.")
      setItems(body.items ?? [])
      const problems = Array.isArray(body.errors) && body.errors.length ? ` ${body.errors.length} rows need a fix.` : ""
      setNotice(`Imported ${body.added} new and updated ${body.updated}.${problems}`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not import that file.")
    } finally {
      setBusy(false)
    }
  }

  if (!ready) return <p className="mt-6">Loading shop inventory…</p>
  if (!shop) {
    return (
      <form onSubmit={(event) => void openShop(event)} className="mt-6 grid max-w-xl gap-3 rounded-3xl border border-[var(--line)] bg-card p-4">
        <h2 className="text-2xl">Open your shop</h2>
        <p className="text-sm text-[var(--muted-ink)]">This account will own the inventory. An admin approves the shop before customers can find it.</p>
        <label className="grid gap-1 text-sm">
          Shop name
          <input className="h-11 rounded-lg border border-[var(--line)] bg-background px-3" required value={openForm.name} onChange={(event) => setOpenForm({ ...openForm, name: event.target.value })} />
        </label>
        <label className="grid gap-1 text-sm">
          City
          <input className="h-11 rounded-lg border border-[var(--line)] bg-background px-3" required value={openForm.city} onChange={(event) => setOpenForm({ ...openForm, city: event.target.value })} />
        </label>
        <label className="grid gap-1 text-sm">
          ZIP
          <input className="h-11 rounded-lg border border-[var(--line)] bg-background px-3" required inputMode="numeric" value={openForm.zip} onChange={(event) => setOpenForm({ ...openForm, zip: event.target.value })} />
        </label>
        <label className="grid gap-1 text-sm">
          Quote email
          <input className="h-11 rounded-lg border border-[var(--line)] bg-background px-3" type="email" required value={openForm.notifyEmail} onChange={(event) => setOpenForm({ ...openForm, notifyEmail: event.target.value })} />
        </label>
        {error ? <p className="text-sm text-red-700" role="alert">{error}</p> : null}
        <button type="submit" className="inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-5 text-primary-foreground" disabled={busy}>
          {busy ? "Opening…" : "Open shop inventory"}
        </button>
      </form>
    )
  }

  return (
    <div className="mt-6 grid gap-4">
      <p className="text-sm text-[var(--muted-ink)]">{shop.name} · {shop.city} · {shop.zip}</p>
      {shop.approvalStatus === "pending" ? (
        <p className="rounded-2xl border border-[var(--line)] bg-card p-3 text-sm">Waiting for an admin to approve this shop. It stays off the public list until then.</p>
      ) : shop.approvalStatus === "rejected" ? (
        <p className="rounded-2xl border border-[var(--line)] bg-card p-3 text-sm">This shop was not approved.</p>
      ) : (
        <p className="text-sm"><Link href="/shops/quotes" className="underline">Quote requests</Link></p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <a href="/api/shops/inventory/template" className="inline-flex min-h-11 items-center rounded-full border border-[var(--line)] px-4 text-sm">
          Download CSV template
        </a>
        <label className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-[var(--line)] px-4 text-sm">
          Import CSV
          <input
            className="sr-only"
            type="file"
            accept=".csv,text/csv"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ""
              if (file) void importCsv(file)
            }}
          />
        </label>
      </div>
      {notice ? <p className="text-sm" role="status">{notice}</p> : null}
      {error ? <p className="text-sm text-red-700" role="alert">{error}</p> : null}
      {items.length ? (
        <ul className="grid gap-3">
          {items.map((item) => (
            <li key={item.id} className="grid gap-2 rounded-3xl border border-[var(--line)] bg-card p-4" data-inventory-item>
              <div className="flex gap-3">
                <PartThumb item={toShopProduct(item, shop.name)} className="size-16 shrink-0 rounded-xl border" />
                <div className="min-w-0">
                  <p className="text-xs tracking-wide text-[var(--muted-ink)] uppercase">{item.categoryLabel}</p>
                  <p className="font-medium">{item.brand} {item.model}</p>
                  <p className="mt-1 flex flex-wrap gap-1">
                    {[item.finish, item.size, item.priceLabel, item.installLabel, item.inStock ? "In stock" : "Out of stock"]
                      .filter(Boolean)
                      .map((chip) => (
                        <span key={chip} className="max-w-[11rem] truncate rounded-full border border-[var(--line)] px-2 py-0.5 text-[11px]">
                          {chip}
                        </span>
                      ))}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="inline-flex min-h-11 items-center rounded-full border border-[var(--line)] px-4 text-sm" onClick={() => void toggleStock(item)}>
                  {item.inStock ? "Mark out of stock" : "Mark in stock"}
                </button>
                <button type="button" className="inline-flex min-h-11 items-center rounded-full border border-[var(--line)] px-4 text-sm" onClick={() => void remove(item)}>
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-3xl border border-[var(--line)] bg-card p-4 text-sm">No parts yet. Add one, or import a CSV.</p>
      )}
      {adding ? (
        <form onSubmit={(event) => void addPart(event)} className="grid gap-3 rounded-3xl border border-[var(--line)] bg-card p-4">
          <h2 className="text-2xl">Add a part</h2>
          <label className="grid gap-1 text-sm">
            Category
            <select className="h-11 rounded-lg border border-[var(--line)] bg-background px-3" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
              {catalog.categories.map((category) => (
                <option key={category.id} value={category.id}>{category.label}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Brand
            <input className="h-11 rounded-lg border border-[var(--line)] bg-background px-3" required value={form.brand} onChange={(event) => setForm({ ...form, brand: event.target.value })} />
          </label>
          <label className="grid gap-1 text-sm">
            Model
            <input className="h-11 rounded-lg border border-[var(--line)] bg-background px-3" required value={form.model} onChange={(event) => setForm({ ...form, model: event.target.value })} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1 text-sm">
              Finish
              <input className="h-11 rounded-lg border border-[var(--line)] bg-background px-3" value={form.finish} onChange={(event) => setForm({ ...form, finish: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm">
              Size
              <input className="h-11 rounded-lg border border-[var(--line)] bg-background px-3" value={form.size} onChange={(event) => setForm({ ...form, size: event.target.value })} />
            </label>
          </div>
          <label className="grid gap-1 text-sm">
            Price
            <input className="h-11 rounded-lg border border-[var(--line)] bg-background px-3" inputMode="decimal" placeholder="249.00" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1 text-sm">
              Price from
              <input className="h-11 rounded-lg border border-[var(--line)] bg-background px-3" inputMode="decimal" placeholder="180.00" value={form.priceMin} onChange={(event) => setForm({ ...form, priceMin: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm">
              Price to
              <input className="h-11 rounded-lg border border-[var(--line)] bg-background px-3" inputMode="decimal" placeholder="240.00" value={form.priceMax} onChange={(event) => setForm({ ...form, priceMax: event.target.value })} />
            </label>
          </div>
          <label className="grid gap-1 text-sm">
            Install price
            <input className="h-11 rounded-lg border border-[var(--line)] bg-background px-3" inputMode="decimal" placeholder="75.00" value={form.installPrice} onChange={(event) => setForm({ ...form, installPrice: event.target.value })} />
          </label>
          <label className="inline-flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" checked={form.inStock} onChange={(event) => setForm({ ...form, inStock: event.target.checked })} />
            In stock
          </label>
          <label className="grid gap-1 text-sm">
            Photo
            <input
              className="text-sm"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => setPhoto(event.target.files?.[0] ?? null)}
            />
          </label>
          <label className="inline-flex min-h-11 items-start gap-2 text-sm">
            <input type="checkbox" checked={attest} onChange={(event) => setAttest(event.target.checked)} />
            I own this photo and have the right to show it.
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-primary-foreground" disabled={busy}>
              {busy ? "Saving…" : "Add part"}
            </button>
            <button type="button" className="inline-flex min-h-11 items-center rounded-full border border-[var(--line)] px-4" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-5 text-primary-foreground" onClick={() => setAdding(true)}>
          Add a part
        </button>
      )}
    </div>
  )
}
