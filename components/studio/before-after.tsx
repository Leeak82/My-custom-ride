"use client"

import { useRef, useState } from "react"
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
  const [failedBefore, setFailedBefore] = useState<string | null>(null)
  const [failedAfter, setFailedAfter] = useState<string | null>(null)
  const [beforeSettled, setBeforeSettled] = useState(false)
  const [afterSettled, setAfterSettled] = useState(false)
  const beforeMissing = failedBefore === before
  const afterMissing = failedAfter === after
  const frame = useRef<HTMLDivElement>(null)

  function setFromClientX(clientX: number) {
    const rect = frame.current?.getBoundingClientRect()
    if (!rect?.width) return
    const next = ((clientX - rect.left) / rect.width) * 100
    setValue(Math.min(98, Math.max(2, next)))
  }

  return (
    <div
      ref={frame}
      className="relative aspect-[4/3] w-full touch-none overflow-hidden rounded-[1.4rem] bg-neutral-700/60 select-none"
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
      <img
        src={before}
        alt=""
        onError={() => { setFailedBefore(before); setBeforeSettled(true) }}
        onLoad={() => { setFailedBefore(null); setBeforeSettled(true) }}
        className="absolute inset-0 h-full w-full object-contain"
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={after}
        alt="Edited photo"
        onError={() => { setFailedAfter(after); setAfterSettled(true) }}
        onLoad={() => { setFailedAfter(null); setAfterSettled(true) }}
        className="absolute inset-0 h-full w-full object-contain"
        style={{ clipPath: beforeMissing ? "none" : `inset(0 0 0 ${value}%)`, visibility: afterMissing ? "hidden" : "visible" }}
      />
      {!beforeSettled || !afterSettled ? (
        <div aria-hidden className="absolute inset-0 z-30 animate-pulse bg-gradient-to-r from-neutral-700 via-neutral-600 to-neutral-700" />
      ) : null}
      {beforeMissing || afterMissing ? (
        <div role="status" className="absolute inset-x-3 top-3 z-20 rounded-xl bg-black/80 px-3 py-2 text-sm text-white">
          {beforeMissing && afterMissing
            ? "These saved photos are unavailable. Upload your photo again to rebuild this look."
            : beforeMissing ? "The original photo is unavailable. Showing the edited photo." : "The edited photo is unavailable. Showing the original photo."}
        </div>
      ) : null}
      <div hidden={beforeMissing || afterMissing}>
        <div className="pointer-events-none absolute inset-y-0 w-1 bg-[#22E6FF] shadow-[0_0_16px_#22E6FF]" style={{ left: `${value}%` }} />
        <button
          type="button"
          role="slider"
          aria-label="Compare before and after"
          aria-valuemin={2}
          aria-valuemax={98}
          aria-valuenow={Math.round(value)}
          aria-valuetext={`${beforeLabel} ${Math.round(value)} percent, ${afterLabel} ${Math.round(100 - value)} percent`}
          className="absolute top-1/2 z-10 grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-[#111] bg-[#C6FF00] text-[#111] shadow-[0_0_0_4px_rgb(34_230_255_/_40%),0_0_22px_#C6FF00] focus-visible:ring-3 focus-visible:ring-[#22E6FF] focus-visible:outline-none"
          style={{ left: `${value}%` }}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") setValue((current) => Math.max(2, current - 3))
            if (event.key === "ArrowRight") setValue((current) => Math.min(98, current + 3))
          }}
        >
          <ChevronsLeftRight className="size-5" />
        </button>
      </div>
      <span className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-black/55 px-3 py-1 text-xs text-white backdrop-blur-sm">
        {beforeLabel}
      </span>
      <span className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-black/55 px-3 py-1 text-xs text-white backdrop-blur-sm">
        {afterLabel}
      </span>
    </div>
  )
}
