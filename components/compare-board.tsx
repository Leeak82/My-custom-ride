"use client"

import { useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import type { RenderDTO } from "@/lib/dto"

export function CompareBoard() {
  const params = useSearchParams()
  const [renders, setRenders] = useState<RenderDTO[]>([])
  const [error, setError] = useState("")

  useEffect(() => {
    const ids = params.get("ids")
    if (!ids) return
    void fetch(`/api/renders?ids=${ids}`)
      .then((response) => response.json())
      .then((body) => setRenders(body.renders || []))
      .catch(() => setError("Could not load those variants."))
  }, [params])

  if (error) return <p role="alert">{error}</p>
  if (!renders.length) return <p>Pick two or three renders in the studio, then open compare.</p>

  return (
    <div className={`grid gap-4 ${renders.length > 2 ? "lg:grid-cols-3" : "lg:grid-cols-2"}`}>
      {renders.map((render) => (
        <figure key={render.id} className="overflow-hidden rounded-2xl border bg-black">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={render.imageUrl} alt={`${render.label} preview`} className="aspect-[4/3] w-full object-contain" />
          <figcaption className="bg-[var(--paper)] p-3 text-sm">
            <div className="font-medium">{render.label}</div>
            <div className="text-[var(--muted-ink)]">{render.optionLabel}</div>
          </figcaption>
        </figure>
      ))}
    </div>
  )
}
