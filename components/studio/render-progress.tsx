"use client"

import { useEffect, useState } from "react"
import { formatElapsed, renderProgressPercent, renderStageLabel } from "@/lib/render-progress"

export function RenderProgress({
  photoUrl,
  startedAt,
  modIndex = 1,
  modCount = 1,
}: {
  photoUrl: string
  startedAt: number
  modIndex?: number
  modCount?: number
}) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [])
  const elapsed = Math.max(0, now - startedAt)
  const stage = renderStageLabel(elapsed)
  const percent = renderProgressPercent(elapsed)
  return (
    <div data-render-state="progress" className="grid gap-3">
      <div className="relative overflow-hidden rounded-2xl bg-black">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photoUrl} alt="" className="aspect-[4/3] w-full object-contain" />
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
          <div
            className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/30 to-transparent"
            style={{ animation: "mcr-shimmer 1.6s linear infinite" }}
          />
        </div>
        <div className="absolute inset-x-0 bottom-0 h-1.5 bg-white/20" aria-hidden>
          <div className="h-full bg-[#C6FF00] transition-[width] duration-300" style={{ width: `${percent}%` }} />
        </div>
      </div>
      <div role="status" aria-live="polite" className="grid gap-1">
        <p className="font-medium">{stage}</p>
        <p className="text-sm text-muted-foreground">
          {formatElapsed(elapsed)}
          {modCount > 1 ? ` · Mod ${modIndex} of ${modCount}` : ""}
          {" · "}Usually 30–60 sec
        </p>
      </div>
    </div>
  )
}
