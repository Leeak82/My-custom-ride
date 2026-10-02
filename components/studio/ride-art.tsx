"use client"

import { useId } from "react"
import { RIDE_COLOR_HEX, type RideBody, type RideColor } from "@/lib/vehicles/popular"

export function RideArt({ body, color }: { body: RideBody; color: RideColor }) {
  const uid = useId().replace(/:/g, "")
  const paint = RIDE_COLOR_HEX[color]
  const stroke = color === "White" || color === "Yellow" || color === "Silver" ? "#4b5160" : "#14161a"
  return (
    <svg viewBox="0 0 200 130" className="size-full" aria-hidden>
      <defs>
        <radialGradient id={`${uid}-studio`} cx="50%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#2c313a" />
          <stop offset="75%" stopColor="#0c0d0f" />
        </radialGradient>
      </defs>
      <rect width="200" height="130" fill="#0c0d0f" />
      <rect width="200" height="130" fill={`url(#${uid}-studio)`} />
      <ellipse cx="100" cy="112" rx="62" ry="6" fill="#000" opacity="0.45" />
      {body === "motorcycle" ? <Motorcycle paint={paint} stroke={stroke} /> : <Car body={body} paint={paint} stroke={stroke} />}
    </svg>
  )
}

function Car({ body, paint, stroke }: { body: Exclude<RideBody, "motorcycle">; paint: string; stroke: string }) {
  const d =
    body === "truck"
      ? "M22 86 L34 70 L58 66 L78 48 L112 46 L124 64 L168 66 L176 86 Z"
      : body === "suv"
        ? "M28 88 L40 62 L62 46 L128 44 L150 60 L168 88 Z"
        : body === "coupe"
          ? "M24 88 L40 74 L70 70 L96 48 L150 58 L176 78 L178 88 Z"
          : "M22 88 L36 74 L64 70 L86 52 L132 50 L156 68 L178 74 L180 88 Z"
  const glass =
    body === "truck"
      ? "M80 50 L108 49 L118 64 L76 66 Z"
      : body === "suv"
        ? "M64 48 L120 47 L136 62 L60 64 Z"
        : body === "coupe"
          ? "M98 52 L142 58 L128 70 L90 70 Z"
          : "M88 54 L128 52 L146 68 L82 70 Z"
  const rear = body === "truck" ? <path d="M124 64 L168 66 L166 78 L124 76 Z" fill="#000" opacity="0.18" /> : null
  return (
    <g>
      <path d={d} fill={paint} stroke={stroke} strokeWidth="2" />
      {rear}
      <path d={glass} fill="#b7d4ea" opacity="0.9" />
      <Wheel cx={body === "coupe" ? 58 : 52} />
      <Wheel cx={body === "truck" ? 156 : 150} />
    </g>
  )
}

function Motorcycle({ paint, stroke }: { paint: string; stroke: string }) {
  return (
    <g>
      <path d="M48 78 L78 78 L96 58 L118 56 L132 70 L150 72" fill="none" stroke={stroke} strokeWidth="4" strokeLinecap="round" />
      <path d="M96 58 L108 48 L126 48 L132 58 Z" fill={paint} stroke={stroke} strokeWidth="2" />
      <path d="M78 78 L96 70 L108 78 Z" fill={paint} stroke={stroke} strokeWidth="2" />
      <Wheel cx={58} />
      <Wheel cx={146} />
    </g>
  )
}

function Wheel({ cx }: { cx: number }) {
  return (
    <g>
      <circle cx={cx} cy="90" r="12" fill="#121316" />
      <circle cx={cx} cy="90" r="5" fill="#8d939c" />
    </g>
  )
}
