"use client"

import { useEffect, useState } from "react"
import { RENDER_DEGRADED_MESSAGE } from "@/lib/ai/render-status"

export function useRenderStatus() {
  const [degraded, setDegraded] = useState(false)
  useEffect(() => {
    let active = true
    void fetch("/api/render-status")
      .then((response) => response.ok ? response.json() : null)
      .then((body) => { if (active) setDegraded(body?.status === "degraded") })
      .catch(() => {})
    return () => { active = false }
  }, [])
  return degraded
}

export function RenderStatusBanner({ degraded }: { degraded?: boolean }) {
  const fetched = useRenderStatus()
  const visible = degraded ?? fetched
  if (!visible) return null
  return (
    <div role="status" className="border-y border-[#c6ff00] bg-black px-4 py-2 text-center font-sans text-sm font-medium text-white shadow-[0_0_18px_-10px_#c6ff00]">
      {RENDER_DEGRADED_MESSAGE}
    </div>
  )
}
