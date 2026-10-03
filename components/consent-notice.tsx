"use client"

import { useState } from "react"
import Link from "next/link"

export function ConsentNotice({ remembered }: { remembered: boolean }) {
  const [open, setOpen] = useState(!remembered)
  if (!open) return null
  return (
    <div
      data-consent-banner
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--line)] bg-[#16181c] px-3 py-2 text-[var(--ink)] shadow-[0_-8px_24px_rgb(0_0_0/0.35)]"
    >
      <div className="mx-auto flex max-w-3xl items-center gap-2">
        <p className="min-w-0 flex-1 text-xs leading-snug">
          Analytics stay off until you allow them. Photos stay out.{" "}
          <Link href="/privacy" className="underline">
            Privacy
          </Link>
        </p>
        <button type="button" className="h-9 shrink-0 rounded-full border px-3 text-xs" onClick={() => void choose("denied", setOpen)}>
          Decline
        </button>
        <button
          type="button"
          className="h-9 shrink-0 rounded-full bg-primary px-3 text-xs text-primary-foreground"
          onClick={() => void choose("granted", setOpen)}
        >
          Allow
        </button>
      </div>
    </div>
  )
}

async function choose(choice: "granted" | "denied", setOpen: (open: boolean) => void) {
  const response = await fetch("/api/consent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ choice }),
  })
  if (!response.ok) return
  document.documentElement.dataset.consent = "set"
  setOpen(false)
}
