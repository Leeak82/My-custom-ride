"use client"

import { useId } from "react"
import { BRAND_LOCKUP, BRAND_NAME } from "@/lib/brand"
import { headingFont } from "@/lib/fonts"
import { cn } from "@/lib/utils"

const WIDTH = { sm: 188, md: 248, lg: 420 } as const

export function Wordmark({
  className,
  size = "md",
}: {
  className?: string
  size?: "sm" | "md" | "lg"
}) {
  const width = WIDTH[size]
  const raw = useId().replace(/:/g, "")
  const chrome = `chrome-${raw}`
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 -28 640 200"
      role="img"
      aria-label={BRAND_NAME}
      className={cn("block h-auto max-w-full shrink-0", className)}
      style={{ width }}
    >
      <defs>
        <linearGradient id={chrome} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="28%" stopColor="#c5ced6" />
          <stop offset="46%" stopColor="#f7fbff" />
          <stop offset="62%" stopColor="#8e9aa6" />
          <stop offset="100%" stopColor="#eef3f6" />
        </linearGradient>
      </defs>
      <text
        x="0"
        y="118"
        fill={`url(#${chrome})`}
        fontFamily={headingFont.style.fontFamily}
        fontSize="118"
        letterSpacing="-2"
      >
        MC<tspan fill="#C6FF00">R</tspan>
      </text>
      <rect x="268" y="28" width="360" height="10" fill="#FF2BD6" />
      <text
        x="268"
        y="86"
        fill="#f4f7f8"
        fontFamily={headingFont.style.fontFamily}
        fontSize="34"
        letterSpacing="3.5"
      >
        {BRAND_LOCKUP}
      </text>
      <rect x="268" y="104" width="360" height="10" fill="#22E6FF" />
    </svg>
  )
}
