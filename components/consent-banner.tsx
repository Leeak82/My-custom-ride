"use client"

import { useEffect, useState } from "react"

type Choice = "granted" | "denied" | null

export function ConsentChoice() {
  const [choice, setChoice] = useState<Choice | "loading">("loading")
  const [note, setNote] = useState("")

  useEffect(() => {
    void fetch("/api/consent")
      .then((response) => response.json())
      .then((body) => setChoice(body.choice === "granted" || body.choice === "denied" ? body.choice : null))
      .catch(() => setChoice(null))
  }, [])

  return (
    <div className="rounded-2xl border bg-card p-4">
      <p className="text-sm text-[var(--muted-ink)]">
        {choice === "loading" ? "Checking this browser…" : choice === "granted" ? "Analytics are on for this browser." : choice === "denied" ? "Analytics are off for this browser." : "You have not chosen yet."}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="h-11 rounded-lg border px-4 text-sm" onClick={() => void choose("denied", setChoice, setNote)}>
          Opt out
        </button>
        <button type="button" className="h-11 min-h-11 rounded-lg bg-primary px-4 text-sm text-primary-foreground" onClick={() => void choose("granted", setChoice, setNote)}>
          Allow analytics
        </button>
      </div>
      {note ? <p className="mt-2 text-sm" role="status">{note}</p> : null}
    </div>
  )
}

async function choose(choice: "granted" | "denied", setChoice: (value: Choice) => void, setNote?: (value: string) => void) {
  const response = await fetch("/api/consent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ choice }),
  })
  if (!response.ok) {
    setNote?.("Could not save that choice.")
    return
  }
  setChoice(choice)
  setNote?.(choice === "granted" ? "Analytics are on. You can opt out here any time." : "Analytics are off. We will not send new events from this browser.")
}
