"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"

type Choice = "granted" | "denied" | null

export function ConsentBanner() {
  const [choice, setChoice] = useState<Choice | "loading">("loading")
  const bar = useRef<HTMLDivElement>(null)

  useEffect(() => {
    void fetch("/api/consent")
      .then((response) => response.json())
      .then((body) => setChoice(body.choice === "granted" || body.choice === "denied" ? body.choice : null))
      .catch(() => setChoice(null))
  }, [])

  useEffect(() => {
    const node = bar.current
    if (!node || choice === "loading" || choice) {
      document.documentElement.style.removeProperty("--consent-bar")
      return
    }
    const apply = () => document.documentElement.style.setProperty("--consent-bar", `${node.offsetHeight}px`)
    apply()
    const observer = new ResizeObserver(apply)
    observer.observe(node)
    return () => {
      observer.disconnect()
      document.documentElement.style.removeProperty("--consent-bar")
    }
  }, [choice])

  if (choice === "loading" || choice) return null

  return (
    <>
    <div aria-hidden className="h-[var(--consent-bar,0px)]" />
    <div ref={bar} className="fixed inset-x-0 bottom-0 z-50 border-t border-[var(--line)] bg-card px-4 py-4 text-[var(--ink)] shadow-[0_-12px_40px_-24px_rgba(0,0,0,0.45)]">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <p className="max-w-3xl text-sm">
          CAR-MODz can count how the studio is used: vehicles, parts, renders, buy clicks, and plans. Photos and exact locations stay out of analytics. We do not sell personal data. Aggregated counts go to PostHog only if you allow it. <Link href="/privacy" className="underline">Privacy</Link>
        </p>
        <div className="flex shrink-0 gap-2">
          <button type="button" className="h-11 min-h-11 rounded-lg border px-4 text-sm" onClick={() => void choose("denied", setChoice)}>
            Do not sell or share
          </button>
          <button type="button" className="h-11 min-h-11 rounded-lg bg-primary px-4 text-sm text-primary-foreground" onClick={() => void choose("granted", setChoice)}>
            Allow analytics
          </button>
        </div>
      </div>
    </div>
    </>
  )
}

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
