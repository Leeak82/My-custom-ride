"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"

export type RateQueueRow = {
  id: string
  caption: string
  status: string
  shareToken: string
  createdAt: string
  label: string
  car: string
}

export function RateQueue({ rows }: { rows: RateQueueRow[] }) {
  const router = useRouter()
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState<string | null>(null)

  async function copyAndDownload(row: RateQueueRow) {
    setNote("")
    setBusy(row.id)
    try {
      await navigator.clipboard.writeText(row.caption)
      const response = await fetch(`/api/share/${row.shareToken}/og?download=1`)
      if (!response.ok) {
        setNote("The caption was copied. The image did not download.")
        return
      }
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url
      link.download = "rate-my-ride.jpg"
      link.click()
      URL.revokeObjectURL(url)
      setNote("Caption copied. Image downloaded.")
    } finally {
      setBusy(null)
    }
  }

  async function markPosted(row: RateQueueRow) {
    setNote("")
    setBusy(row.id)
    try {
      const response = await fetch(`/api/admin/rate-my-ride/${row.id}`, { method: "POST" })
      if (!response.ok) {
        setNote("Could not mark that post.")
        return
      }
      router.refresh()
    } finally {
      setBusy(null)
    }
  }

  if (!rows.length) return <p className="mt-8">No Rate My Ride posts yet.</p>
  return (
    <ul className="mt-8 grid gap-4">
      {rows.map((row) => (
        <li key={row.id} className="grid gap-3 rounded-2xl border bg-card p-4 sm:grid-cols-[240px_1fr]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/share/${row.shareToken}/og`} alt="" className="aspect-[1200/630] w-full rounded-xl bg-black object-cover" />
          <div className="grid content-start gap-2">
            <p className="text-sm text-[var(--muted-ink)]">{row.createdAt} · {row.status}</p>
            <p className="text-xs tracking-wide text-[var(--muted-ink)] uppercase">Vehicle</p>
            <p className="font-heading text-2xl">{row.car || row.label}</p>
            <p>{row.caption}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="h-11 rounded-full border px-4 text-sm" disabled={busy === row.id} onClick={() => void copyAndDownload(row)}>
                Copy caption + download image
              </button>
              {row.status !== "posted" ? (
                <button type="button" className="h-11 rounded-full bg-primary px-4 text-sm text-primary-foreground" disabled={busy === row.id} onClick={() => void markPosted(row)}>
                  Mark posted
                </button>
              ) : null}
            </div>
          </div>
        </li>
      ))}
      {note ? <li className="text-sm" role="status">{note}</li> : null}
    </ul>
  )
}
