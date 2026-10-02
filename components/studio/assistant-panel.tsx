"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { PartOptionRow } from "@/components/studio/part-card"
import type { Suggestion } from "@/lib/assistant/tools"
import { getProduct, type VehicleQuery } from "@/lib/catalog"

type Line = { role: "user" | "assistant"; content: string }

export function AssistantPanel({
  vehicle,
  zip,
  kind,
  onApply,
}: {
  vehicle: VehicleQuery | null
  zip: string
  kind: "exterior" | "interior"
  onApply: (productId: string) => void
}) {
  const [lines, setLines] = useState<Line[]>([])
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [draft, setDraft] = useState("")
  const [busy, setBusy] = useState(false)
  const [source, setSource] = useState("")
  const [error, setError] = useState("")

  async function send() {
    const content = draft.trim()
    if (!content || busy) return
    const next = [...lines, { role: "user" as const, content }]
    setLines(next)
    setDraft("")
    setBusy(true)
    setError("")
    setSuggestions([])
    let assistant = ""
    setLines([...next, { role: "assistant", content: "" }])
    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next, vehicle, zip, kind }),
      })
      if (!response.ok || !response.body) throw new Error("The assistant did not answer.")
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ""
      while (true) {
        const chunk = await reader.read()
        if (chunk.done) break
        buffer += decoder.decode(chunk.value, { stream: true })
        const parts = buffer.split("\n")
        buffer = parts.pop() ?? ""
        for (const part of parts) {
          const payload = part.trim()
          if (!payload.startsWith("data:")) continue
          const event = JSON.parse(payload.slice(5)) as {
            type: string
            delta?: string
            suggestions?: Suggestion[]
            source?: string
            model?: string | null
            message?: string
          }
          if (event.type === "meta") setSource(event.source === "openai" ? event.model || "OpenAI" : "Local catalog search")
          if (event.type === "text" && event.delta) {
            assistant += event.delta
            const text = assistant
            setLines([...next, { role: "assistant", content: text }])
          }
          if (event.type === "suggestions" && event.suggestions) setSuggestions(event.suggestions)
          if (event.type === "error") throw new Error(event.message || "The assistant failed.")
        }
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The assistant failed.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="grid gap-3 rounded-2xl border p-4">
      <div>
        <p className="font-heading text-xl">Build assistant</p>
        <p className="text-sm text-muted-foreground">
          Describe a look. Parts, fitment, and shops come from the catalog tools.
          {source ? ` ${source}.` : ""}
        </p>
      </div>
      <div className="grid max-h-64 gap-2 overflow-y-auto text-sm" aria-live="polite">
        {lines.length ? lines.map((line, index) => (
          <p key={`${line.role}-${index}`} className={line.role === "user" ? "text-foreground" : "text-muted-foreground"}>
            <span className="font-medium text-foreground">{line.role === "user" ? "You" : "Assistant"}: </span>
            {line.content || (busy ? "…" : "")}
          </p>
        )) : (
          <p className="text-muted-foreground">Try “aggressive JDM under $1500” or “murdered out”.</p>
        )}
      </div>
      {suggestions.length ? (
        <ul className="grid gap-2">
          {suggestions.map((item) => {
            const product = getProduct(item.productId)
            return (
              <li key={item.productId} className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  {product ? (
                    <PartOptionRow item={product} infoExtra={item.reason} />
                  ) : (
                    <span className="font-medium">{item.label}</span>
                  )}
                </div>
                <Button type="button" variant="outline" className="h-11 shrink-0" onClick={() => onApply(item.productId)}>
                  Apply
                </Button>
              </li>
            )
          })}
        </ul>
      ) : null}
      {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          void send()
        }}
      >
        <input
          className="h-11 w-0 min-w-0 flex-1 rounded-lg border bg-background px-3 text-sm"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Aggressive JDM, under $1500"
          aria-label="Describe the look"
        />
        <Button type="submit" className="h-11" disabled={busy || !draft.trim()}>
          {busy ? "…" : "Ask"}
        </Button>
      </form>
    </section>
  )
}
