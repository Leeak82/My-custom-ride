"use client"

import { useId } from "react"
import { illustrationSpec, licensedImageUrl, type IllustrationSpec, type SpokeStyle } from "@/lib/part-art"
import { buildFallback } from "@/lib/mod-fallbacks"
import type { CategoryId, InteriorSection, Product } from "@/lib/catalog"
import { cn } from "@/lib/utils"

export function PartThumb({ item, className, label }: { item: Product; className?: string; label?: string }) {
  const name = label || `${item.brand} ${item.model}`
  const shopPhoto = item.shopOwned && item.imageUrl?.startsWith("/api/shops/inventory/") ? item.imageUrl : null
  const photo = shopPhoto || licensedImageUrl(item)
  if (photo) {
    return (
      <span className={cn("relative block overflow-hidden bg-[#0c0d0f]", className)}>
        <img src={photo} alt={`${name} photo`} className={cn("size-full", shopPhoto ? "object-cover" : "object-contain")} />
        {shopPhoto ? (
          <span className="pointer-events-none absolute inset-x-0 bottom-0.5 truncate px-0.5 text-center text-[7px] font-medium tracking-wide text-white/80">
            Shop photo
          </span>
        ) : item.imageCredit ? (
          <span className="pointer-events-none absolute inset-x-0 bottom-0.5 truncate px-0.5 text-center text-[7px] font-medium tracking-wide text-white/80">
            {item.imageCredit}
          </span>
        ) : null}
      </span>
    )
  }
  return (
    <span className={cn("relative block overflow-hidden bg-[#0c0d0f]", className)}>
      <PartIllustration product={item} label={name} />
    </span>
  )
}

export function CategoryArt({
  category,
  section,
  label,
  className,
}: {
  category: CategoryId
  section?: InteriorSection
  label: string
  className?: string
}) {
  const base = buildFallback(category, "generic")
  const product = section ? { ...base, region: section, section } : base
  return (
    <span className={cn("relative block overflow-hidden bg-[#0c0d0f]", className)}>
      <PartIllustration product={product} label={label} quiet />
    </span>
  )
}

export function PartIllustration({ product, label, quiet = false }: { product: Product; label?: string; quiet?: boolean }) {
  const spec = illustrationSpec(product)
  const uid = useId().replace(/:/g, "")
  const name = label || `${product.brand} ${product.model}`
  return (
    <span className="relative block size-full" role="img" aria-label={`${name} illustration`}>
      <svg viewBox="0 0 64 64" className="size-full" aria-hidden>
        <StudioBackdrop uid={uid} />
        <Art spec={spec} uid={uid} />
      </svg>
      {quiet ? null : (
        <span className="pointer-events-none absolute inset-x-0 bottom-0.5 text-center text-[7px] font-medium tracking-wide text-white/80" aria-hidden>
          Illustration
        </span>
      )}
    </span>
  )
}

function StudioBackdrop({ uid }: { uid: string }) {
  return (
    <>
      <defs>
        <radialGradient id={`${uid}-studio`} cx="50%" cy="28%" r="68%">
          <stop offset="0%" stopColor="#2a2e36" />
          <stop offset="70%" stopColor="#0c0d0f" />
        </radialGradient>
      </defs>
      <rect width="64" height="64" fill="#0c0d0f" />
      <rect width="64" height="64" fill={`url(#${uid}-studio)`} />
      <ellipse cx="32" cy="56" rx="18" ry="2.2" fill="#000" opacity="0.45" />
    </>
  )
}

function Art({ spec, uid }: { spec: IllustrationSpec; uid: string }) {
  switch (spec.kind) {
    case "wheel":
      return <Wheel spokes={spec.spokes} color={spec.color} uid={uid} />
    case "tire":
      return <Tire tread={spec.tread} />
    case "chip":
      return <Chip color={spec.color} finish={spec.finish} uid={uid} />
    case "tint":
      return <Tint vlt={spec.vlt} />
    case "stance":
      return <Stance inches={spec.inches} />
    case "light":
      return <Lamp style={spec.style} color={spec.color} />
    case "caliper":
      return <Caliper color={spec.color} />
    case "glow":
      return <Underglow color={spec.color} uid={uid} />
    case "seat":
      return <Seat color={spec.color} stitch={spec.stitch} />
    case "steering":
      return <Steering color={spec.color} style={spec.style} />
    case "ambient":
      return <Ambient color={spec.color} uid={uid} />
    case "body":
      return <BodyKit style={spec.style} />
    case "exhaust":
      return <Exhaust color={spec.color} />
    case "audio":
      return <Sub />
    case "graphic":
      return <Graphic color={spec.color} style={spec.style} />
    case "logo":
      return <FleetLogo />
    case "shift":
      return <Shift color={spec.color} />
    case "plate":
      return <Sill color={spec.color} />
    case "headliner":
      return <Headliner color={spec.color} />
    case "floor":
      return <Floor color={spec.color} />
    case "bar":
      return <Bars color={spec.color} />
    case "lever":
      return <Lever color={spec.color} />
    case "screen":
      return <Screen color={spec.color} />
    case "tank":
      return <Tank color={spec.color} />
  }
}

function polar(cx: number, cy: number, r: number, deg: number) {
  const a = ((deg - 90) * Math.PI) / 180
  return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r }
}

function Wheel({ spokes, color, uid }: { spokes: SpokeStyle; color: string; uid: string }) {
  const count = { five: 5, six: 6, ten: 10, eight: 8, split: 6, y: 5, mesh: 18, rally: 8, beadlock: 6, multi: 12 }[spokes]
  const wide = spokes === "five" || spokes === "rally" || spokes === "beadlock"
  const bolts = Array.from({ length: spokes === "beadlock" ? 8 : 0 }, (_, i) => polar(32, 27, 16.2, (360 / 8) * i))
  return (
    <>
      <defs>
        <radialGradient id={`${uid}-cap`} cx="35%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#f2f2f2" />
          <stop offset="100%" stopColor="#6e7178" />
        </radialGradient>
      </defs>
      <circle cx="32" cy="27" r="20" fill="#14161a" stroke="#3a3e46" strokeWidth="3.2" />
      <circle cx="32" cy="27" r="16.4" fill="#1c1e22" stroke={color} strokeWidth="1.4" />
      {spokes === "mesh" ? (
        <>
          <circle cx="32" cy="27" r="12" fill="none" stroke={color} strokeWidth="0.6" opacity="0.85" />
          <circle cx="32" cy="27" r="8" fill="none" stroke={color} strokeWidth="0.6" opacity="0.85" />
        </>
      ) : null}
      {Array.from({ length: count }, (_, i) => {
        const deg = (360 / count) * i
        const inner = polar(32, 27, spokes === "mesh" ? 4.5 : 5.2, deg)
        const outer = polar(32, 27, 15.2, deg)
        if (spokes === "split") {
          const left = polar(32, 27, 15.2, deg - 7)
          const right = polar(32, 27, 15.2, deg + 7)
          return (
            <g key={i} stroke={color} strokeWidth="1.15" strokeLinecap="round">
              <line x1="32" y1="27" x2={left.x} y2={left.y} />
              <line x1="32" y1="27" x2={right.x} y2={right.y} />
            </g>
          )
        }
        if (spokes === "y") {
          const fork = polar(32, 27, 10, deg)
          const left = polar(32, 27, 15.2, deg - 10)
          const right = polar(32, 27, 15.2, deg + 10)
          return (
            <g key={i} stroke={color} strokeWidth="1.35" strokeLinecap="round" fill="none">
              <line x1="32" y1="27" x2={fork.x} y2={fork.y} />
              <line x1={fork.x} y1={fork.y} x2={left.x} y2={left.y} />
              <line x1={fork.x} y1={fork.y} x2={right.x} y2={right.y} />
            </g>
          )
        }
        return (
          <line
            key={i}
            x1={inner.x}
            y1={inner.y}
            x2={outer.x}
            y2={outer.y}
            stroke={color}
            strokeWidth={wide ? 2.6 : spokes === "mesh" ? 0.55 : 1.15}
            strokeLinecap="round"
          />
        )
      })}
      {bolts.map((bolt, i) => (
        <circle key={i} cx={bolt.x} cy={bolt.y} r="1.1" fill="#d5d7dc" />
      ))}
      <circle cx="32" cy="27" r="4.2" fill={`url(#${uid}-cap)`} stroke="#8d9096" strokeWidth="0.6" />
    </>
  )
}

function Tire({ tread }: { tread: "all-season" | "summer" | "winter" | "mud" | "slick" }) {
  const blocks = tread === "slick" ? 0 : tread === "mud" ? 8 : tread === "summer" ? 22 : 14
  return (
    <>
      <circle cx="32" cy="27" r="18" fill="#1a1c20" stroke="#4a4e55" strokeWidth="4" />
      <circle cx="32" cy="27" r="11" fill="#101114" stroke="#2c2f35" strokeWidth="1" />
      {Array.from({ length: blocks }, (_, i) => {
        const p = polar(32, 27, 16.2, (360 / blocks) * i)
        const wide = tread === "mud" ? 3.4 : tread === "winter" ? 1.2 : 1.8
        return <rect key={i} x={p.x - wide / 2} y={p.y - 2.2} width={wide} height="4.4" rx="0.4" fill="#c5c8ce" transform={`rotate(${(360 / blocks) * i} ${p.x} ${p.y})`} />
      })}
      {tread === "summer" ? <circle cx="32" cy="27" r="15.2" fill="none" stroke="#9aa0a8" strokeWidth="0.6" /> : null}
    </>
  )
}

function Chip({ color, finish, uid }: { color: string; finish: "gloss" | "matte" | "satin" | "carbon"; uid: string }) {
  return (
    <>
      <defs>
        <linearGradient id={`${uid}-gloss`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff" stopOpacity={finish === "gloss" ? 0.55 : finish === "satin" ? 0.28 : 0.08} />
          <stop offset="42%" stopColor="#fff" stopOpacity="0" />
          <stop offset="100%" stopColor="#000" stopOpacity={finish === "matte" ? 0.05 : 0.28} />
        </linearGradient>
        <pattern id={`${uid}-weave`} width="6" height="6" patternUnits="userSpaceOnUse">
          <rect width="6" height="6" fill={color} />
          <path d="M0 6 L6 0 M-1 1 L1 -1 M5 7 L7 5" stroke="#111" strokeWidth="1.1" opacity="0.55" />
        </pattern>
      </defs>
      <rect x="14" y="12" width="36" height="32" rx="6" fill={finish === "carbon" ? `url(#${uid}-weave)` : color} stroke="#ffffff22" />
      {finish === "carbon" ? null : <rect x="14" y="12" width="36" height="32" rx="6" fill={`url(#${uid}-gloss)`} />}
      <rect x="18" y="16" width="16" height="3" rx="1.5" fill="#fff" opacity={finish === "gloss" ? 0.45 : finish === "satin" ? 0.22 : 0} />
    </>
  )
}

function Tint({ vlt }: { vlt: number }) {
  const shade = Math.min(0.92, Math.max(0.08, 1 - vlt / 100))
  const ink = vlt >= 50 ? "#102033" : "#f4f7fb"
  return (
    <>
      <path d="M14 14 H50 L46 44 H18 Z" fill="#9ec9e6" />
      <path d="M14 14 H50 L46 44 H18 Z" fill="#071018" opacity={shade} />
      <path d="M14 14 H50 L46 44 H18 Z" fill="none" stroke="#d5dde6" strokeWidth="1.4" />
      <path d="M32 14 V44" stroke="#d5dde6" strokeWidth="0.7" opacity="0.8" />
      <text x="32" y="32" textAnchor="middle" fontSize="9" fontWeight="700" fill={ink}>
        {vlt}%
      </text>
    </>
  )
}

function Stance({ inches }: { inches: number }) {
  const shift = Math.max(-12, Math.min(12, -inches * 3.4))
  const y = 22 + shift
  const label = inches < 0 ? `${Math.abs(inches)}″ drop` : inches > 0 ? `${Math.abs(inches)}″ lift` : "Stock"
  return (
    <>
      <line x1="8" y1="50" x2="56" y2="50" stroke="#3a3e46" strokeWidth="1.2" />
      <path d={`M12 ${y + 10} H22 L27 ${y + 4} H40 L46 ${y + 10} H52 V${y + 16} H12 Z`} fill="#d7dbe2" />
      <circle cx="22" cy={y + 16} r="3.4" fill="#111" stroke="#c5c7cb" />
      <circle cx="44" cy={y + 16} r="3.4" fill="#111" stroke="#c5c7cb" />
      <path
        d={inches < 0 ? "M32 8 V16 M28 13 L32 17 L36 13" : inches > 0 ? "M32 17 V8 M28 12 L32 8 L36 12" : "M26 12 H38"}
        stroke="#C6FF00"
        strokeWidth="1.6"
        fill="none"
        strokeLinecap="round"
      />
      <text x="32" y="58" textAnchor="middle" fontSize="6" fill="#C6FF00">
        {label}
      </text>
    </>
  )
}

function Lamp({ style, color }: { style: "projector" | "signal" | "bar"; color: string }) {
  if (style === "signal") {
    return (
      <>
        <rect x="20" y="20" width="24" height="14" rx="4" fill="#1a1c20" stroke="#555" />
        <circle cx="32" cy="27" r="4.5" fill={color} />
      </>
    )
  }
  if (style === "bar") {
    return <rect x="12" y="24" width="40" height="6" rx="3" fill={color} />
  }
  return (
    <>
      <path d="M14 22 H40 L50 27 L40 34 H14 Z" fill="#16181c" stroke="#5c6168" />
      <circle cx="26" cy="28" r="5" fill="#e8f4ff" />
      <circle cx="26" cy="28" r="2.4" fill="#9fd0ff" />
      <rect x="34" y="25" width="8" height="2" rx="1" fill={color} />
    </>
  )
}

function Caliper({ color }: { color: string }) {
  return (
    <>
      <circle cx="30" cy="28" r="12" fill="none" stroke="#8a8e96" strokeWidth="3" />
      <path d="M18 20 H38 Q44 20 44 28 Q44 36 38 36 H22 L18 32 V24 Z" fill={color} />
      <circle cx="24" cy="26" r="1.3" fill="#111" />
      <circle cx="32" cy="26" r="1.3" fill="#111" />
    </>
  )
}

function Underglow({ color, uid }: { color: string; uid: string }) {
  return (
    <>
      <defs>
        <filter id={`${uid}-blur`}>
          <feGaussianBlur stdDeviation="1.6" />
        </filter>
      </defs>
      <ellipse cx="32" cy="40" rx="18" ry="4" fill={color} filter={`url(#${uid}-blur)`} opacity="0.9" />
      <path d="M14 30 H50 L46 36 H18 Z" fill="#d7dbe2" />
      <rect x="18" y="36" width="28" height="2" fill={color} />
    </>
  )
}

function Seat({ color, stitch }: { color: string; stitch: boolean }) {
  return (
    <>
      <path d="M24 7 H40 Q45 7 45 12 V16 H19 V12 Q19 7 24 7 Z" fill={color} stroke="#ffffff55" strokeWidth="0.6" />
      <path d="M15 18 H49 Q52 18 52 24 V36 Q52 44 42 46 H22 Q12 44 12 36 V24 Q12 18 15 18 Z" fill={color} stroke="#ffffff44" strokeWidth="0.6" />
      <path d="M14 40 H50 Q53 48 44 51 H20 Q11 48 14 40 Z" fill={color} />
      <path d="M15 22 H22 V40 H15 Z" fill="#000" opacity="0.28" />
      <path d="M42 22 H49 V40 H42 Z" fill="#000" opacity="0.28" />
      {stitch ? (
        <g stroke="#E10600" strokeWidth="1.25" fill="none" strokeLinecap="round">
          <path d="M26 18 V47" />
          <path d="M32 16 V49" />
          <path d="M38 18 V47" />
          <path d="M20 43 H44" />
        </g>
      ) : (
        <path d="M22 30 H42" stroke="#000" strokeWidth="2.2" opacity="0.22" />
      )}
    </>
  )
}

function Steering({ color, style }: { color: string; style: "three" | "wood" | "flat" }) {
  const wood = style === "wood"
  const rim = wood ? "#8A5A32" : color
  const spoke = wood ? "#e4e7ee" : "#d5d8de"
  return (
    <>
      {style === "flat" ? (
        <path d="M17.6 36.2 A16 16 0 1 1 46.4 36.2 Z" fill="#14161a" stroke={rim} strokeWidth="4.6" strokeLinejoin="round" />
      ) : (
        <circle cx="32" cy="28" r="16" fill="#14161a" stroke={rim} strokeWidth="4.6" />
      )}
      {wood ? <circle cx="32" cy="28" r="16" fill="none" stroke="#e7c89a" strokeWidth="1.3" strokeDasharray="1.6 2.4" /> : null}
      <g stroke={spoke} strokeWidth={wood ? 1.7 : 2.8} strokeLinecap="round">
        <line x1="32" y1="28" x2="32" y2="15" />
        <line x1="32" y1="28" x2="20.5" y2="35" />
        <line x1="32" y1="28" x2="43.5" y2="35" />
      </g>
      <circle cx="32" cy="28" r="3.4" fill={wood ? "#f4f1ea" : "#f2f2f2"} stroke="#222" strokeWidth="0.4" />
      {style === "three" ? <circle cx="32" cy="27.2" r="1.15" fill="#8d939c" /> : null}
    </>
  )
}

function Ambient({ color, uid }: { color: string; uid: string }) {
  return (
    <>
      <defs>
        <filter id={`${uid}-glow`}>
          <feGaussianBlur stdDeviation="1.4" />
        </filter>
      </defs>
      <path d="M12 34 H52 L48 42 H16 Z" fill="#1c1e22" />
      <path d="M14 36 H50" stroke={color} strokeWidth="2" filter={`url(#${uid}-glow)`} />
      <path d="M18 18 H46 V30 H18 Z" fill="#121316" stroke="#333" />
    </>
  )
}

function BodyKit({ style }: { style: "lip" | "flare" }) {
  return (
    <>
      <path d="M12 24 H52 L48 34 H16 Z" fill="#d7dbe2" />
      {style === "flare" ? (
        <path d="M10 28 H18 V36 H10 Z M46 28 H54 V36 H46 Z" fill="#2a2a2a" />
      ) : (
        <path d="M18 34 H46 L44 40 H20 Z" fill="#1a1a1a" />
      )}
    </>
  )
}

function Exhaust({ color }: { color: string }) {
  return (
    <>
      <rect x="14" y="26" width="22" height="8" rx="2" fill="#8d9198" />
      <ellipse cx="42" cy="30" rx="8" ry="6" fill={color} stroke="#ddd" strokeWidth="0.6" />
      <ellipse cx="42" cy="30" rx="4" ry="3" fill="#111" />
    </>
  )
}

function Sub() {
  return (
    <>
      <rect x="16" y="16" width="32" height="28" rx="3" fill="#1c1c1c" stroke="#444" />
      <circle cx="32" cy="30" r="8" fill="none" stroke="#888" strokeWidth="1.4" />
      <circle cx="32" cy="30" r="3" fill="#333" />
    </>
  )
}

function Graphic({ color, style }: { color: string; style: "stripe" | "hood" | "script" | "sticker" | "number" | "sponsor" | "mark" }) {
  return (
    <>
      <path d="M14 22 H50 L46 40 H18 Z" fill="#d5d8de" />
      {style === "stripe" ? <path d="M30 18 V42 M34 18 V42" stroke={color} strokeWidth="2" /> : null}
      {style === "hood" ? <path d="M24 22 H40 L38 32 H26 Z" fill={color} /> : null}
      {style === "script" ? <path d="M22 32 C28 24 36 36 44 26" stroke={color} strokeWidth="1.6" fill="none" /> : null}
      {style === "sticker" ? <rect x="36" y="28" width="8" height="6" rx="1" fill={color} /> : null}
      {style === "number" ? <text x="32" y="36" textAnchor="middle" fontSize="12" fontWeight="700" fill={color}>1</text> : null}
      {style === "sponsor" ? <rect x="20" y="28" width="24" height="8" rx="1" fill={color} /> : null}
      {style === "mark" ? <circle cx="32" cy="32" r="5" fill={color} /> : null}
    </>
  )
}

function FleetLogo() {
  return (
    <>
      <path d="M16 20 H48 V40 H16 Z" fill="#e8eaee" />
      <rect x="22" y="26" width="20" height="8" rx="1" fill="#111" />
    </>
  )
}

function Shift({ color }: { color: string }) {
  return (
    <>
      <rect x="30" y="28" width="4" height="14" fill="#888" />
      <circle cx="32" cy="22" r="6" fill={color} stroke="#ddd" />
    </>
  )
}

function Sill({ color }: { color: string }) {
  return <path d="M10 30 H54 L50 36 H14 Z" fill={color} stroke="#ffffff44" />
}

function Headliner({ color }: { color: string }) {
  return <path d="M12 28 Q32 12 52 28 V36 H12 Z" fill={color} />
}

function Floor({ color }: { color: string }) {
  return (
    <>
      <path d="M12 26 H52 L46 42 H18 Z" fill={color} />
      <path d="M20 30 H44" stroke="#000" strokeWidth="0.6" opacity="0.3" />
    </>
  )
}

function Bars({ color }: { color: string }) {
  return <path d="M10 30 H54" stroke={color} strokeWidth="4" strokeLinecap="round" />
}

function Lever({ color }: { color: string }) {
  return <path d="M22 38 L30 18 H40 L34 38 Z" fill={color} stroke="#ddd" />
}

function Screen({ color }: { color: string }) {
  return <path d="M16 34 Q32 14 48 34" fill={color} opacity="0.85" stroke="#fff" strokeWidth="0.6" />
}

function Tank({ color }: { color: string }) {
  return <path d="M20 18 H44 Q48 28 44 40 H20 Q16 28 20 18 Z" fill="#c5c7cb" stroke={color} strokeWidth="3" />
}
