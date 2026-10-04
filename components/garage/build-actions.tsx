"use client"

import { useState } from "react"
import Link from "next/link"
import type { GarageBuild } from "@/lib/garage-types"
import { SavePhotoButton } from "@/components/save-photo-button"

export function BuildActions({
  build,
  versionId,
  downloadUrl,
  onChanged,
  prefetchSave = false,
}: {
  build: GarageBuild
  versionId?: string
  downloadUrl?: string
  onChanged: () => void
  prefetchSave?: boolean
}) {
  const [renaming, setRenaming] = useState(false)
  const [title, setTitle] = useState(build.title)
  const [confirming, setConfirming] = useState(false)
  const [shareUrl, setShareUrl] = useState("")
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)

  async function rename(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setNote("")
    const response = await fetch(`/api/builds/${build.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    })
    const body = await response.json()
    setBusy(false)
    if (!response.ok) {
      setNote(body.error?.message || "Could not rename this build.")
      return
    }
    setRenaming(false)
    onChanged()
  }

  async function duplicate() {
    setBusy(true)
    setNote("")
    const response = await fetch(`/api/builds/${build.id}/duplicate`, { method: "POST" })
    const body = await response.json()
    setBusy(false)
    if (!response.ok) {
      setNote(body.error?.message || "Could not copy this build.")
      return
    }
    onChanged()
  }

  async function remove() {
    setBusy(true)
    setNote("")
    const response = await fetch(`/api/builds/${build.id}`, { method: "DELETE" })
    const body = await response.json()
    setBusy(false)
    if (!response.ok) {
      setNote(body.error?.message || "Could not delete this build.")
      return
    }
    onChanged()
  }

  async function share() {
    setBusy(true)
    setNote("")
    const response = await fetch(`/api/renders/${versionId || build.id}/share`, { method: "POST" })
    const body = await response.json()
    setBusy(false)
    if (!response.ok) {
      setNote(body.error?.message || "Could not share this build.")
      return
    }
    setShareUrl(body.url)
    await navigator.clipboard?.writeText(body.url).catch(() => undefined)
  }

  return (
    <div className="grid gap-2">
      {renaming ? (
        <form onSubmit={(event) => void rename(event)} className="flex flex-wrap gap-2">
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className="h-11 min-w-0 flex-1 rounded-full border border-[var(--line)] bg-transparent px-4"
            aria-label="Build name"
            maxLength={80}
            required
          />
          <button type="submit" className="inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-primary-foreground" disabled={busy}>
            Save name
          </button>
        </form>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="inline-flex min-h-11 items-center rounded-full border border-[var(--line)] px-4" onClick={() => setRenaming((current) => !current)}>
          Rename
        </button>
        <button type="button" className="inline-flex min-h-11 items-center rounded-full border border-[var(--line)] px-4" disabled={busy} onClick={() => void duplicate()}>
          Duplicate
        </button>
        <Link href={`/studio?remix=${build.id}`} className="inline-flex min-h-11 items-center rounded-full border border-[var(--line)] px-4">
          Remix in studio
        </Link>
        <button type="button" className="inline-flex min-h-11 items-center rounded-full border border-[var(--line)] px-4" disabled={busy} onClick={() => void share()}>
          Share
        </button>
        <div className="w-full"><SavePhotoButton url={downloadUrl || build.downloadUrl} prefetch={prefetchSave} /></div>
        {confirming ? (
          <button type="button" className="inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-primary-foreground" disabled={busy} onClick={() => void remove()}>
            Yes, delete
          </button>
        ) : (
          <button type="button" className="inline-flex min-h-11 items-center rounded-full border border-[var(--line)] px-4" onClick={() => setConfirming(true)}>
            Delete
          </button>
        )}
      </div>
      {shareUrl ? <p className="text-sm break-all text-[var(--muted-ink)]">Shared link: {shareUrl}</p> : null}
      {note ? <p className="text-sm" role="status">{note}</p> : null}
    </div>
  )
}
