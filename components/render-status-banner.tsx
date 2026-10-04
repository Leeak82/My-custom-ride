"use client"

import { useCallback, useEffect, useState } from "react"
import { RENDER_DEGRADED_MESSAGE } from "@/lib/ai/render-status"

export const RENDER_STATUS_BANNER_ID = "render-status-banner"

export function useRenderStatus() {
  const [degraded, setDegraded] = useState(false)
  const refresh = useCallback(async () => {
    try {
      const response = await fetch(`/api/render-status?t=${Date.now()}`, { cache: "no-store" })
      if (!response.ok) return
      const body = await response.json()
      setDegraded(body?.status === "degraded")
    } catch {
      // Keep the last known state if the status check itself is unavailable.
    }
  }, [])

  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => {
    if (!degraded) return
    const timer = window.setInterval(() => void refresh(), 60_000)
    return () => window.clearInterval(timer)
  }, [degraded, refresh])

  return { degraded, setDegraded, refresh }
}

export function RenderStatusBanner({ degraded }: { degraded: boolean }) {
  if (!degraded) return null
  return (
    <div id={RENDER_STATUS_BANNER_ID} role="status" className="border-y border-[#c6ff00] bg-black px-4 py-2 text-center font-sans text-sm font-medium text-white shadow-[0_0_18px_-10px_#c6ff00]">
      {RENDER_DEGRADED_MESSAGE}
    </div>
  )
}

export function HomeRenderStatusBanner() {
  const { degraded } = useRenderStatus()
  return <RenderStatusBanner degraded={degraded} />
}
