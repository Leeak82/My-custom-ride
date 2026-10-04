"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { PartThumb } from "@/components/studio/part-illustration"
import { InfoTip } from "@/components/studio/part-card"
import { getProduct } from "@/lib/catalog"
import { shortPrice } from "@/lib/part-copy"
import { useRouter } from "next/navigation"
import { BuildActions } from "@/components/garage/build-actions"
import { BuildPreview, useBuildVersion } from "@/components/garage/build-preview"
import type { GarageBuild } from "@/lib/garage-types"

export function BuildDetail({ id }: { id: string }) {
  const router = useRouter()
  const [build, setBuild] = useState<GarageBuild | null>(null)
  const [note, setNote] = useState("")

  const load = useCallback(async () => {
    const response = await fetch(`/api/builds/${id}`)
    if (response.status === 401) {
      router.replace("/login")
      return
    }
    const body = await response.json()
    if (response.status === 404) {
      router.replace("/dashboard")
      return
    }
    if (!response.ok) {
      setNote(body.error?.message || "Could not open that build.")
      return
    }
    setBuild(body.build)
  }, [id, router])

  useEffect(() => {
    void load()
  }, [load])

  if (!build) return <p className="text-[var(--muted-ink)]">{note || "Loading this build…"}</p>

  return (
    <BuildDetailView
      build={build}
      onChanged={() => {
        void fetch(`/api/builds/${id}`).then(async (response) => {
          if (response.status === 404) {
            router.replace("/dashboard")
            return
          }
          await load()
        })
      }}
    />
  )
}

function BuildDetailView({
  build,
  onChanged,
}: {
  build: GarageBuild
  onChanged: () => void
}) {
  const { versions, selected, setIndex } = useBuildVersion(build)
  const index = Math.max(0, versions.findIndex((version) => version.id === selected.id))
  return (
    <div className="grid gap-4">
      <Link href="/dashboard" className="inline-flex min-h-11 items-center underline">Back to My Garage</Link>
      <h1 className="text-4xl">{build.title}</h1>
      <div className="flex items-center gap-2">
        <span className="text-[var(--muted-ink)]">{build.estimateLabel}</span>
        <InfoTip label="Estimate" text="Catalog ranges, before tax and install." />
      </div>
      <BuildPreview build={build} index={index} onIndex={setIndex} />
      <ul className="grid gap-2">
        {build.parts.map((part) => {
          const product = getProduct(part.productId)
          const price = product ? shortPrice(product) : null
          return (
            <li key={part.renderId} className="flex items-center gap-3 rounded-2xl border border-[var(--line)] px-3 py-2">
              {product ? <PartThumb item={product} label={part.label} className="size-14 shrink-0 rounded-xl border" /> : null}
              <div className="min-w-0 flex-1">
                <p className="truncate">{part.label}</p>
                <span className="mt-1 inline-flex rounded-full border border-[var(--line)] px-2 py-0.5 text-[11px]">{price || "Price on request"}</span>
              </div>
              {part.priceNote && part.priceNote !== price ? <InfoTip label={part.label} text={part.priceNote} /> : null}
            </li>
          )
        })}
      </ul>
      <BuildActions build={build} versionId={selected.id} downloadUrl={selected.downloadUrl} onChanged={onChanged} prefetchSave />
    </div>
  )
}
