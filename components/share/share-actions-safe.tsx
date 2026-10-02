"use client"

import { useEffect, useState } from "react"
import { Flame, Share2, Trash2, WandSparkles } from "lucide-react"

type Vote = "fire" | "trash"

export function ShareActionsSafe({ token }: { token: string }) {
  const [counts, setCounts] = useState({ fire: 0, trash: 0 })
  const [vote, setVote] = useState<Vote | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void fetch(`/api/public/votes/${encodeURIComponent(token)}`).then((r) => r.json()).then((b) => setCounts(b.counts || counts)).catch(() => undefined)
  }, [token])

  async function cast(next: Vote) {
    if (busy) return
    setBusy(true)
    try {
      const response = await fetch(`/api/public/votes/${encodeURIComponent(token)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ vote: next }) })
      const body = await response.json()
      if (response.ok) { setVote(next); setCounts(body.counts) }
    } finally { setBusy(false) }
  }

  async function share() {
    const url = window.location.href
    if (navigator.share) await navigator.share({ title: "My Custom Ride", text: "Check out this build", url }).catch(() => undefined)
    else await navigator.clipboard.writeText(url)
  }

  return <section className="mt-6 rounded-3xl border border-white/10 bg-white/[0.04] p-4">
    <div className="grid grid-cols-2 gap-3">
      <button disabled={busy} aria-pressed={vote === "fire"} onClick={() => void cast("fire")} className="rounded-2xl border border-white/10 px-4 py-3 font-semibold"><Flame className="mx-auto h-5 w-5" />Fire · {counts.fire}</button>
      <button disabled={busy} aria-pressed={vote === "trash"} onClick={() => void cast("trash")} className="rounded-2xl border border-white/10 px-4 py-3 font-semibold"><Trash2 className="mx-auto h-5 w-5" />Trash · {counts.trash}</button>
    </div>
    <a href={`/remix/${encodeURIComponent(token)}`} className="mt-3 flex items-center justify-center gap-2 rounded-2xl bg-foreground px-4 py-3 font-bold text-background"><WandSparkles className="h-5 w-5" />Try this on my car</a>
    <button type="button" onClick={() => void share()} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 px-3 py-3"><Share2 className="h-4 w-4" />Share build</button>
  </section>
}
