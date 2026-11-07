"use client"

import { useEffect, useState } from "react"

type QuoteRow = {
  id: string
  car: string
  name: string
  status: string
  mods: string
  quote: { priceLabel: string; notes: string; eta: string } | null
}

export function QuotesApp() {
  const [rows, setRows] = useState<QuoteRow[]>([])
  const [error, setError] = useState("")
  const [ready, setReady] = useState(false)
  const [drafts, setDrafts] = useState<Record<string, { price: string; notes: string; eta: string }>>({})

  useEffect(() => {
    void fetch("/api/shops/quotes")
      .then((response) => response.json())
      .then((body) => {
        if (body.error) throw new Error(body.error.message)
        setRows(body.quotes ?? [])
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load quote requests."))
      .finally(() => setReady(true))
  }, [])

  async function send(id: string) {
    const draft = drafts[id] ?? { price: "", notes: "", eta: "" }
    setError("")
    const response = await fetch("/api/shops/quotes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ leadId: id, ...draft }),
    })
    const body = await response.json().catch(() => null)
    if (!response.ok) {
      setError(body?.error?.message || "Could not save that quote.")
      return
    }
    setRows((current) => current.map((row) => (
      row.id === id
        ? { ...row, quote: { priceLabel: `$${(body.quote.priceCents / 100).toFixed(2)}`, notes: body.quote.notes, eta: body.quote.eta } }
        : row
    )))
  }

  if (!ready) return <p className="mt-6">Loading quote requests…</p>
  if (!rows.length) return <p className="mt-6">{error || "No quote requests yet."}</p>
  return (
    <ul className="mt-6 grid gap-4">
      {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
      {rows.map((row) => {
        const draft = drafts[row.id] ?? { price: "", notes: "", eta: "" }
        return (
          <li key={row.id} className="grid gap-2 rounded-2xl border bg-card p-4">
            <p className="font-medium">{row.car}</p>
            <p className="text-sm text-[var(--muted-ink)]">{row.name} · {row.status}</p>
            {row.quote ? <p className="text-sm">Quoted {row.quote.priceLabel} · {row.quote.eta}</p> : null}
            <form
              className="grid gap-2 sm:grid-cols-3"
              onSubmit={(event) => {
                event.preventDefault()
                void send(row.id)
              }}
            >
              <label className="grid gap-1 text-sm">
                Price
                <input className="h-11 rounded-lg border bg-background px-3" inputMode="decimal" value={draft.price} onChange={(event) => setDrafts({ ...drafts, [row.id]: { ...draft, price: event.target.value } })} required />
              </label>
              <label className="grid gap-1 text-sm">
                ETA
                <input className="h-11 rounded-lg border bg-background px-3" value={draft.eta} onChange={(event) => setDrafts({ ...drafts, [row.id]: { ...draft, eta: event.target.value } })} required />
              </label>
              <label className="grid gap-1 text-sm sm:col-span-3">
                Notes
                <input className="h-11 rounded-lg border bg-background px-3" value={draft.notes} onChange={(event) => setDrafts({ ...drafts, [row.id]: { ...draft, notes: event.target.value } })} />
              </label>
              <button type="submit" className="min-h-11 rounded-full bg-primary px-4 text-primary-foreground sm:col-span-3">Send quote</button>
            </form>
          </li>
        )
      })}
    </ul>
  )
}
