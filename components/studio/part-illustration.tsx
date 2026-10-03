"use client"

import { useState } from "react"
import { categoryPhotoUrl, productPhotoUrl } from "@/lib/catalog-photo"
import { licensedImageUrl } from "@/lib/part-art"
import type { Product } from "@/lib/catalog"
import { cn } from "@/lib/utils"

/** Product photograph first. The category photograph is only used when that file is missing. */
export function PartThumb({ item, className, label }: { item: Product; className?: string; label?: string }) {
  const name = label || `${item.brand} ${item.model}`
  const shopPhoto = item.shopOwned && item.imageUrl?.startsWith("/api/shops/inventory/") ? item.imageUrl : null
  const category = categoryPhotoUrl(item.category, item.section || item.region)
  const preferred = shopPhoto || licensedImageUrl(item) || productPhotoUrl(item.id)
  const [src, setSrc] = useState(preferred)
  return (
    <span className={cn("relative block overflow-hidden bg-[#0c0d0f]", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={`${name} photo`}
        loading="lazy"
        onError={() => {
          if (src !== category) setSrc(category)
        }}
        className="size-full object-cover"
      />
    </span>
  )
}
