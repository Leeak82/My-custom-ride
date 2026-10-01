"use client"

import { useEffect, useRef, useState } from "react"
import { ChevronsLeftRight } from "lucide-react"

export function BeforeAfter({
  before,
  after,
  beforeLabel = "Before",
  afterLabel = "After",
}: {
  before: string
  after: string
  beforeLabel?: string
  afterLabel?: string
}) {
  const [value, setValue] = useState(50)
  const frame = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setValue(50)
  }, [before, after])

  function setFromClientX(clientX: number) {
    const rect = frame.current?.getBoundingClientRect()
    if (!rect?.width) return
    const next = ((clientX - rect.left) / rect.width) * 100
    setValue(Math.min(98, Math.max(2, next)))
  }

  return (
    <div
      ref={frame}
      className="relative aspect-[4/3] w-full touch-none overflow-hidden rounded-[1.4rem] bg-black select-none"
      onPointerDown={(event) => {
        frame.current?.setPointerCapture(event.pointerId)
        setFromClientX(event.clientX)
      }}
      onPointerMove={(event) => {
        if (event.buttons === 0 && !frame.current?.hasPointerCapture(event.pointerId)) return
        setFromClientX(event.clientX)
      }}
    >
      {/* User renders are already sized with sharp. Skip the optimizer. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={before} alt="" className="absolute inset-0 h-full w-full object-contain" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={after}
        alt="Edited photo"
        className="absolute inset-0 h-full w-full object-contain"
        style={{ clipPath: `inset(0 ${100 - value}% 0 0)` }}
      />
      <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-white" style={{ left: `${value}%` }} />
      <button
        type="button"
        role="slider"
        aria-label="Compare before and after"
        aria-valuemin={2}
        aria-valuemax={98}
        aria-valuenow={Math.round(value)}
        aria-valuetext={`${afterLabel} ${Math.round(value)} percent`}
        className="absolute top-1/2 z-10 grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-black shadow-[0_8px_24px_rgba(0,0,0,0.35)] focus-visible:ring-3 focus-visible:ring-white/80 focus-visible:outline-none"
        style={{ left: `${value}%` }}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") setValue((current) => Math.max(2, current - 3))
          if (event.key === "ArrowRight") setValue((current) => Math.min(98, current + 3))
        }}
      >
        <ChevronsLeftRight className="size-5" />
      </button>
      <span className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-black/55 px-3 py-1 text-xs text-white backdrop-blur-sm">
        {beforeLabel}
      </span>
      <span className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-black/55 px-3 py-1 text-xs text-white backdrop-blur-sm">
        {afterLabel}
      </span>
    </div>
  )
}
