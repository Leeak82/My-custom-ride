"use client"

import { useEffect, useState } from "react"
import { formatElapsed, renderStageLabel, renderStagePercent } from "@/lib/render-progress"

export function RenderProgress({
  photoUrl,
  startedAt,
  stage = "preparing",
  modIndex = 1,
  modCount = 1,
}: {
  photoUrl: string
  startedAt: number
  stage?: string
  modIndex?: number
  modCount?: number
}) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [])
  const elapsed = Math.max(0, now - startedAt)
  const label = renderStageLabel(stage)
  const percent = renderStagePercent(stage)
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
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-3 pt-10 pb-3 text-white" role="status" aria-live="polite">
          <p className="font-medium">{label}</p>
          <p className="text-sm text-white/80">
            {formatElapsed(elapsed)}
            {modCount > 1 ? ` · Mod ${modIndex} of ${modCount}` : ""}
            {" · "}Usually 30–60 sec
          </p>
          <div className="mt-2 h-3 overflow-hidden rounded-full bg-white/25" aria-hidden>
            <div className="h-full rounded-full bg-[#C6FF00] transition-[width] duration-300" style={{ width: `${percent}%` }} />
          </div>
        </div>
      </div>
    </div>
  )
}
