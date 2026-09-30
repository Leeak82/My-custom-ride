"use client"

import { useState } from "react"
import * as Slider from "@radix-ui/react-slider"
import { motion, useReducedMotion } from "framer-motion"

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
  const [value, setValue] = useState(58)
  const reduce = useReducedMotion()
  return (
    <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-black">
      {/* User renders are already sized with sharp. Skip the optimizer. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={before} alt="" className="absolute inset-0 h-full w-full object-contain" />
      <motion.img
        src={after}
        alt="Edited photo"
        className="absolute inset-0 h-full w-full object-contain"
        style={{ clipPath: `inset(0 ${100 - value}% 0 0)` }}
        initial={reduce ? false : { opacity: 0.4 }}
        animate={{ opacity: 1 }}
      />
      <div
        className="pointer-events-none absolute inset-y-0 w-px bg-white/90"
        style={{ left: `${value}%` }}
      />
      <span className="pointer-events-none absolute top-3 left-3 rounded-full bg-black/60 px-2 py-1 text-[11px] tracking-wide text-white">
        {beforeLabel}
      </span>
      <span className="pointer-events-none absolute top-3 right-3 rounded-full bg-black/60 px-2 py-1 text-[11px] tracking-wide text-white">
        {afterLabel}
      </span>
      <Slider.Root
        className="absolute inset-x-0 bottom-0 flex h-14 touch-none items-center px-4"
        value={[value]}
        min={2}
        max={98}
        step={1}
        onValueChange={([next]) => setValue(next ?? 58)}
        aria-label="Reveal more of the edited photo"
        aria-valuetext={`${afterLabel} ${value} percent`}
      >
        <Slider.Track className="relative h-1.5 grow rounded-full bg-white/30">
          <Slider.Range className="absolute h-full rounded-full bg-white" />
        </Slider.Track>
        <Slider.Thumb className="block size-6 rounded-full border-2 border-white bg-[var(--shop,#e23b12)] shadow focus-visible:ring-3 focus-visible:ring-white/80 focus-visible:outline-none" />
      </Slider.Root>
    </div>
  )
}
