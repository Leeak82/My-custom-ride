"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { PartThumb } from "@/components/studio/part-illustration"
import { BuildActions } from "@/components/garage/build-actions"
import { getProduct } from "@/lib/catalog"
import { shortPrice } from "@/lib/part-copy"
import { BuildPreview, useBuildVersion } from "@/components/garage/build-preview"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { GarageAccount, GarageBuild, GarageQuote, GarageVehicle } from "@/lib/garage-types"
import { PLANS, money, type ConsumerPlanId } from "@/lib/plans"

type Draft = { year: string; make: string; model: string; trim: string }

const emptyDraft: Draft = { year: "", make: "", model: "", trim: "" }

export function GarageApp() {
  const params = useSearchParams()
  const router = useRouter()
  const [vehicles, setVehicles] = useState<GarageVehicle[]>([])
  const [builds, setBuilds] = useState<GarageBuild[]>([])
  const [quotes, setQuotes] = useState<GarageQuote[]>([])
  const [account, setAccount] = useState<GarageAccount | null>(null)
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  const [editing, setEditing] = useState<string | null>(null)
  const [photoFor, setPhotoFor] = useState<string | null>(null)
  const [note, setNote] = useState("")
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [adding, setAdding] = useState(false)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    const response = await fetch("/api/garage")
    if (response.status === 401) {
      router.replace("/login?next=/dashboard")
      return
    }
    const body = await response.json()
    if (!response.ok) {
      setNote(body.error?.message || "Could not load My Garage.")
      setLoading(false)
      return
    }
    setVehicles(body.vehicles)
    setBuilds(body.builds)
    setQuotes(body.quotes)
    setAccount(body.account)
    setLoading(false)
  }, [router])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const sessionId = params.get("session_id")
    if (params.get("checkout") !== "success" || !sessionId) return
    void fetch("/api/checkout/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId }),
    }).then(async (response) => {
      const body = await response.json()
      setNote(response.ok ? "Checkout confirmed. The plan or top-up is on the account." : body.error?.message)
      await load()
    })
  }, [params, load])

  async function saveVehicle(event: React.FormEvent) {
    event.preventDefault()
    setNote("")
    const payload = { year: draft.year, make: draft.make, model: draft.model, trim: draft.trim }
    const response = await fetch(editing ? `/api/garage/vehicles/${editing}` : "/api/garage/vehicles", {
      method: editing ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
    const body = await response.json()
    if (!response.ok) {
      setNote(body.error?.message || "Could not save that vehicle.")
      return
    }
    setDraft(emptyDraft)
    setEditing(null)
    setAdding(false)
    await load()
  }

  async function removeVehicle(id: string) {
    const response = await fetch(`/api/garage/vehicles/${id}`, { method: "DELETE" })
    const body = await response.json()
    if (!response.ok) {
      setNote(body.error?.message || "Could not delete that vehicle.")
      return
    }
    await load()
  }

  async function uploadPhoto(id: string, file: File) {
    const form = new FormData()
    form.set("file", file)
    const response = await fetch(`/api/garage/vehicles/${id}/photo`, { method: "POST", body: form })
    const body = await response.json()
    if (!response.ok) {
      setNote(body.error?.message || "Could not save that photo.")
      return
    }
    setPhotoFor(null)
    await load()
  }

  async function openPortal() {
    const response = await fetch("/api/billing/portal", { method: "POST" })
    const body = await response.json()
    if (!response.ok) {
      setNote(body.error?.message || "Could not open billing.")
      return
    }
    if (body.url) {
      window.location.href = body.url
      return
    }
    setNote(body.message || "Billing stays on this page until a Stripe customer exists.")
  }

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" })
    window.location.href = "/login"
  }

  async function deleteAccount() {
    const response = await fetch("/api/auth/account", { method: "DELETE" })
    if (!response.ok) {
      const body = await response.json()
      setNote(body.error?.message || "Could not delete the account.")
      return
    }
    window.location.href = "/login"
  }

  if (loading) return <p className="text-[var(--muted-ink)]">Loading your garage…</p>

  const credits = account?.credits
  const badge = credits?.planName || (credits && credits.introRemaining > 0 ? "Intro" : "No plan")
  const remaining = !credits
    ? ""
    : credits.unlimited
      ? "Unlimited renders"
      : credits.planName
      ? `${credits.planRemaining} of ${credits.planAllowance} renders left this month`
      : credits.introRemaining > 0
        ? `${credits.introRemaining} of ${credits.introAllowance} intro renders left`
        : `${credits.rendersRemaining} renders left`

  return (
    <div className="grid gap-10">
      <section className="flex flex-col gap-4 rounded-[1.7rem] border border-[var(--line)] bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="sticker">{badge}</p>
          <p className="mt-3 text-lg">{remaining}</p>
          {credits && credits.bonusRemaining + credits.topupRemaining > 0 ? (
            <p className="mt-1 text-sm text-[var(--muted-ink)]">
              {credits.bonusRemaining} bonus and {credits.topupRemaining} top-up renders are also on the account.
            </p>
          ) : null}
        </div>
        <Link href="/pricing" className="inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-5 text-primary-foreground">
          Upgrade
        </Link>
      </section>
      {note ? <p role="status">{note}</p> : null}

      <section>
        <h2 className="text-3xl">Vehicles</h2>
        {vehicles.length === 0 ? (
          <p className="mt-2 max-w-xl text-[var(--muted-ink)]">No vehicles yet. Add one here, or start from a photo in the studio.</p>
        ) : (
          <ul className="mt-4 grid gap-3">
            {vehicles.map((vehicle) => (
              <li key={vehicle.id} className="flex flex-col gap-3 rounded-2xl border border-[var(--line)] p-3 sm:flex-row sm:items-center">
                {vehicle.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={vehicle.photoUrl} alt="" className="h-24 w-full rounded-xl bg-black object-contain sm:w-36" />
                ) : (
                  <div className="grid h-24 w-full place-items-center rounded-xl bg-black text-xs text-white/70 sm:w-36">No photo</div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-lg">{[vehicle.year, vehicle.make, vehicle.model, vehicle.trim].filter(Boolean).join(" ")}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center rounded-full border border-[var(--line)] px-4"
                    onClick={() => {
                      setEditing(vehicle.id)
                      setDraft({
                        year: vehicle.year ? String(vehicle.year) : "",
                        make: vehicle.make,
                        model: vehicle.model,
                        trim: vehicle.trim,
                      })
                    }}
                  >
                    Edit
                  </button>
                  <button type="button" className="inline-flex min-h-11 items-center rounded-full border border-[var(--line)] px-4" onClick={() => setPhotoFor(vehicle.id)}>
                    Photo
                  </button>
                  <button type="button" className="inline-flex min-h-11 items-center rounded-full border border-[var(--line)] px-4" onClick={() => void removeVehicle(vehicle.id)}>
                    Delete
                  </button>
                </div>
                {photoFor === vehicle.id ? (
                  <label className="text-sm">
                    Choose a photo
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/heic"
                      className="mt-1 block w-full text-sm"
                      onChange={(event) => {
                        const file = event.target.files?.[0]
                        if (file) void uploadPhoto(vehicle.id, file)
                      }}
                    />
                  </label>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {adding || editing ? (
        <form onSubmit={(event) => void saveVehicle(event)} className="mt-4 grid gap-3 rounded-2xl border border-[var(--line)] p-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="year">Year</Label>
            <Input id="year" inputMode="numeric" value={draft.year} onChange={(event) => setDraft({ ...draft, year: event.target.value })} className="mt-1 h-11" />
          </div>
          <div>
            <Label htmlFor="make">Make</Label>
            <Input id="make" required value={draft.make} onChange={(event) => setDraft({ ...draft, make: event.target.value })} className="mt-1 h-11" />
          </div>
          <div>
            <Label htmlFor="model">Model</Label>
            <Input id="model" required value={draft.model} onChange={(event) => setDraft({ ...draft, model: event.target.value })} className="mt-1 h-11" />
          </div>
          <div>
            <Label htmlFor="trim">Trim</Label>
            <Input id="trim" value={draft.trim} onChange={(event) => setDraft({ ...draft, trim: event.target.value })} className="mt-1 h-11" />
          </div>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Button type="submit" className="h-11">{editing ? "Save vehicle" : "Add vehicle"}</Button>
            <Button type="button" variant="outline" className="h-11" onClick={() => { setEditing(null); setAdding(false); setDraft(emptyDraft) }}>
              Cancel
            </Button>
          </div>
        </form>
        ) : (
          <button type="button" className="mt-4 inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-primary-foreground" onClick={() => setAdding(true)}>
            Add vehicle
          </button>
        )}
      </section>

      <section>
        <div className="flex items-end justify-between gap-3">
          <h2 className="text-3xl">My Builds</h2>
          <Link href="/studio" className="inline-flex min-h-11 items-center text-sm underline">Open studio</Link>
        </div>
        {builds.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-[var(--line)] p-5">
            <p>No builds yet. Render a look in the studio and it is saved here.</p>
            <Link href="/studio" className="mt-4 inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-primary-foreground">Start in the studio</Link>
          </div>
        ) : (
          <ul className="mt-4 grid gap-4">
            {builds.map((build) => (
              <li key={build.id} className="grid gap-3 rounded-[1.4rem] border border-[var(--line)] p-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-2xl">{build.title}</h3>
                    <p className="text-sm text-[var(--muted-ink)]">{build.estimateLabel}</p>
                  </div>
                  <Link href={`/dashboard/builds/${build.id}`} className="inline-flex min-h-11 items-center underline">Details</Link>
                </div>
                <BuildCard build={build} onChanged={() => void load()} />
                <ul className="grid gap-2">
                  {build.parts.map((part) => {
                    const product = getProduct(part.productId)
                    const price = product ? shortPrice(product) : null
                    return (
                      <li key={part.renderId} className="flex items-center gap-2">
                        {product ? <PartThumb item={product} label={part.label} className="size-12 shrink-0 rounded-lg border" /> : null}
                        <span className="min-w-0 truncate text-sm">{part.label}</span>
                        <span className="shrink-0 rounded-full border border-[var(--line)] px-2 py-0.5 text-[11px]">{price || "Price on request"}</span>
                      </li>
                    )
                  })}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="text-3xl">Quote requests</h2>
        {quotes.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-[var(--line)] p-5">
            <p>No quote requests yet. Render a look, then ask a shop from the studio.</p>
            <Link href="/studio" className="mt-4 inline-flex min-h-11 items-center rounded-full border border-[var(--line)] px-5">Open studio</Link>
          </div>
        ) : (
          <ul className="mt-4 grid gap-3">
            {quotes.map((quote) => (
              <li key={quote.id} className="rounded-2xl border border-[var(--line)] p-4">
                <p className="text-lg">{quote.car}</p>
                <p className="mt-1 text-sm">{quote.statusLabel}{quote.shopName || quote.shopSlug ? ` · ${quote.shopName || quote.shopSlug}` : ""}</p>
                {quote.mods ? <p className="mt-1 text-sm text-[var(--muted-ink)]">{quote.mods}</p> : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-[1.7rem] border border-[var(--line)] p-5">
        <h2 className="text-3xl">Account</h2>
        <p className="mt-3">{account?.email}</p>
        <p className="mt-1 text-[var(--muted-ink)]">{credits?.planName ? `${credits.planName}${credits.interval ? ` · ${credits.interval}` : ""}` : "No paid plan"}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="button" className="h-11" disabled={!account?.paymentsOpen} onClick={() => void openPortal()}>Billing</Button>
          <Button type="button" variant="outline" className="h-11" onClick={() => void signOut()}>Sign out</Button>
          {confirmDelete ? (
            <Button type="button" variant="outline" className="h-11" onClick={() => void deleteAccount()}>Delete my account</Button>
          ) : (
            <Button type="button" variant="outline" className="h-11" onClick={() => setConfirmDelete(true)}>Delete account</Button>
          )}
        </div>
        {account?.paymentsOpen ? null : (
          <div className="mt-4 grid gap-2">
            <p className="text-sm text-[var(--muted-ink)]">Payments open soon</p>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(PLANS) as ConsumerPlanId[]).map((id) => (
                <Button key={id} type="button" variant="outline" className="h-11" disabled>
                  {PLANS[id].name} {money(PLANS[id].monthlyCents)}/mo
                </Button>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  )
}

function BuildCard({ build, onChanged }: { build: GarageBuild; onChanged: () => void }) {
  const { versions, selected, setIndex } = useBuildVersion(build)
  const index = Math.max(0, versions.findIndex((version) => version.id === selected.id))
  return (
    <>
      <BuildPreview build={build} index={index} onIndex={setIndex} />
      <BuildActions build={build} versionId={selected.id} downloadUrl={selected.downloadUrl} onChanged={onChanged} />
    </>
  )
}
