"use client"

import { useEffect, useState } from "react"
import { Copy, ExternalLink, Flame, Share2, Trash2, WandSparkles } from "lucide-react"

type Vote = "fire" | "trash"
type Counts = { fire: number; trash: number }

export function ShareActions({ token }: { token: string }) {
  const [copied, setCopied] = useState(false)
  const [vote, setVote] = useState<Vote | null>(null)
  const [counts, setCounts] = useState<Counts>({ fire: 0, trash: 0 })
  const [voting, setVoting] = useState(false)

  useEffect(() => {
    void fetch(`/api/public/votes/${encodeURIComponent(token)}`)
      .then((response) => response.json())
      .then((body) => setCounts(body.counts || { fire: 0, trash: 0 }))
      .catch(() => undefined)
  }, [token])

  async function cast(next: Vote) {
    if (voting) return
    setVoting(true)
    try {
      const response = await fetch(`/api/public/votes/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vote: next }),
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error?.message || "Could not save vote.")
      setVote(next)
      setCounts(body.counts)
    } finally {
      setVoting(false)
    }
  }

  async function share() {
    const url = window.location.href
    if (navigator.share) {
      await navigator.share({ title: "My Custom Ride", text: "Check out this build on My Custom Ride", url }).catch(() => undefined)
      return
    }
    await navigator.clipboard.writeText(url)
    setCopied(true)
  }

  async function copyLink() {
    await navigator.clipboard.writeText(window.location.href)
    setCopied(true)
  }

  function facebook() {
    window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(window.location.href)}`, "_blank", "noopener,noreferrer")
  }

  function tryOnMyCar() {
    window.location.href = `/studio?remix=${encodeURIComponent(token)}`
  }

  return (
    <section className="mt-6 rounded-3xl border border-white/10 bg-white/[0.04] p-4" aria-label="Build actions">
      <div className="grid grid-cols-2 gap-3">
        <button disabled={voting} type="button" onClick={() => void cast("fire")} aria-pressed={vote === "fire"} className="rounded-2xl border border-white/10 px-4 py-3 font-semibold aria-pressed:border-orange-400 aria-pressed:bg-orange-400/10">
          <Flame className="mx-auto mb-1 h-5 w-5" /> Fire · {counts.fire}
        </button>
        <button disabled={voting} type="button" onClick={() => void cast("trash")} aria-pressed={vote === "trash"} className="rounded-2xl border border-white/10 px-4 py-3 font-semibold aria-pressed:border-red-400 aria-pressed:bg-red-400/10">
          <Trash2 className="mx-auto mb-1 h-5 w-5" /> Trash · {counts.trash}
        </button>
      </div>
      <button type="button" onClick={tryOnMyCar} className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-foreground px-4 py-3 font-bold text-background">
        <WandSparkles className="h-5 w-5" /> Try this on my car
      </button>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <button type="button" onClick={share} className="rounded-xl border border-white/10 px-3 py-2 text-sm"><Share2 className="mx-auto mb-1 h-4 w-4" />Share</button>
        <button type="button" onClick={facebook} className="rounded-xl border border-white/10 px-3 py-2 text-sm"><ExternalLink className="mx-auto mb-1 h-4 w-4" />Facebook</button>
        <button type="button" onClick={copyLink} className="rounded-xl border border-white/10 px-3 py-2 text-sm"><Copy className="mx-auto mb-1 h-4 w-4" />{copied ? "Copied" : "Copy"}</button>
      </div>
    </section>
  )
}
