"use client"

import { useState } from "react"
import { licensedImageUrl } from "@/lib/part-art"
import type { Product } from "@/lib/catalog"
import { cn } from "@/lib/utils"

/** Display actual catalog/shop photos only. Product names remain visible when no photo exists. */
export function PartThumb({ item, className, label }: { item: Product; className?: string; label?: string }) {
  const name = label || `${item.brand} ${item.model}`
  const shopPhoto = item.shopOwned && item.imageUrl?.startsWith("/api/shops/inventory/") ? item.imageUrl : null
  const photo = shopPhoto || licensedImageUrl(item)
  const [failedPhoto, setFailedPhoto] = useState("")
  if (!photo || failedPhoto === photo) return null
  return (
    <span className={cn("relative block overflow-hidden bg-[#0c0d0f]", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo} alt={`${name} photo`} loading="lazy" onError={() => setFailedPhoto(photo)} className={cn("size-full", shopPhoto ? "object-cover" : "object-contain")} />
    </span>
  )
}
