"use client"

import { useState } from "react"
import { BeforeAfter } from "@/components/studio/before-after"
import type { GarageBuild } from "@/lib/garage-types"

export function useBuildVersion(build: GarageBuild) {
  const [index, setIndex] = useState(0)
  const versions = build.versions.length
    ? build.versions
    : [{ id: build.id, label: "A", afterUrl: build.afterUrl, downloadUrl: build.downloadUrl }]
  const selected = versions[Math.min(index, versions.length - 1)]
  return { versions, selected, setIndex }
}

export function BuildPreview({
  build,
  index,
  onIndex,
}: {
  build: GarageBuild
  index: number
  onIndex: (index: number) => void
}) {
  const versions = build.versions.length
    ? build.versions
    : [{ id: build.id, label: "A", afterUrl: build.afterUrl, downloadUrl: build.downloadUrl }]
  const selected = versions[Math.min(index, versions.length - 1)]
  return (
    <div className="grid gap-2">
      <BeforeAfter before={build.beforeUrl} after={selected.afterUrl} />
      {versions.length > 1 ? (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Versions">
          {versions.map((version, itemIndex) => (
            <button
              key={version.id}
              type="button"
              aria-pressed={itemIndex === index}
              className="inline-flex min-h-11 items-center rounded-full border border-[var(--line)] px-4 aria-pressed:border-[#C6FF00] aria-pressed:bg-[#C6FF00]/15"
              onClick={() => onIndex(itemIndex)}
            >
              Version {version.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
