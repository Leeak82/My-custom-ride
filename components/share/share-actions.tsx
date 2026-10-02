"use client"

import { useState } from "react"
import { Copy, Facebook, Flame, Share2, Trash2, WandSparkles } from "lucide-react"

export function ShareActions({ token }: { token: string }) {
  const [copied, setCopied] = useState(false)
  const [vote, setVote] = useState<"fire" | "trash" | null>(null)

  async function share() {
    const url = window.location.href
    const data = { title: "My Custom Ride", text: "Check out this build on My Custom Ride", url }
    if (navigator.share) {
      await navigator.share(data).catch(() => undefined)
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
    const target = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(window.location.href)}`
    window.open(target, "_blank", "noopener,noreferrer")
  }

  function tryOnMyCar() {
    const params = new URLSearchParams({ remix: token })
    window.location.href = `/studio?${params.toString()}`
  }

  return (
    <section className="mt-6 rounded-3xl border border-white/10 bg-white/[0.04] p-4" aria-label="Build actions">
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={() => setVote("fire")} aria-pressed={vote === "fire"} className="rounded-2xl border border-white/10 px-4 py-3 font-semibold aria-pressed:border-orange-400 aria-pressed:bg-orange-400/10">
          <Flame className="mx-auto mb-1 h-5 w-5" /> Fire
        </button>
        <button type="button" onClick={() => setVote("trash")} aria-pressed={vote === "trash"} className="rounded-2xl border border-white/10 px-4 py-3 font-semibold aria-pressed:border-red-400 aria-pressed:bg-red-400/10">
          <Trash2 className="mx-auto mb-1 h-5 w-5" /> Trash
        </button>
      </div>

      <button type="button" onClick={tryOnMyCar} className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-foreground px-4 py-3 font-bold text-background">
        <WandSparkles className="h-5 w-5" /> Try this on my car
      </button>

      <div className="mt-3 grid grid-cols-3 gap-2">
        <button type="button" onClick={share} className="rounded-xl border border-white/10 px-3 py-2 text-sm"><Share2 className="mx-auto mb-1 h-4 w-4" />Share</button>
        <button type="button" onClick={facebook} className="rounded-xl border border-white/10 px-3 py-2 text-sm"><Facebook className="mx-auto mb-1 h-4 w-4" />Facebook</button>
        <button type="button" onClick={copyLink} className="rounded-xl border border-white/10 px-3 py-2 text-sm"><Copy className="mx-auto mb-1 h-4 w-4" />{copied ? "Copied" : "Copy"}</button>
      </div>
      {vote ? <p className="mt-3 text-center text-xs text-muted-foreground">Vote selected. Persistent community voting is coming in the next test pass.</p> : null}
    </section>
  )
}
