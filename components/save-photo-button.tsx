"use client"

import { useEffect, useRef, useState } from "react"
import { Download } from "lucide-react"

export function SavePhotoButton({ url, className = "" }: { url: string; className?: string }) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState("")
  const prefetched = useRef<Promise<{ blob: Blob; filename: string }> | null>(null)

  useEffect(() => { prefetched.current = null }, [url])

  function load(layout: "photo" | "compare" = "photo") {
    const target = new URL(url, window.location.origin)
    target.searchParams.set("download", "1")
    if (layout === "compare") target.searchParams.set("layout", "compare")
    return fetch(target.toString(), { credentials: "same-origin", cache: "no-store" }).then(async (response) => {
      if (!response.ok) throw new Error("save_failed")
      const disposition = response.headers.get("content-disposition") || ""
      const filename = disposition.match(/filename="([^"]+)"/)?.[1] || (layout === "compare" ? "mycustomride-before-after.jpg" : "mycustomride.jpg")
      return { blob: await response.blob(), filename }
    })
  }

  function prefetch() { prefetched.current ||= load() }

  async function save(layout: "photo" | "compare") {
    setBusy(true); setNote("")
    try {
      const result = layout === "photo" && prefetched.current ? await prefetched.current : await load(layout)
      const file = new File([result.blob], result.filename, { type: "image/jpeg" })
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title: "My Custom Ride" }); return }
        catch (error) { if (error instanceof DOMException && error.name === "AbortError") return }
      }
      const objectUrl = URL.createObjectURL(result.blob)
      const anchor = document.createElement("a"); anchor.href = objectUrl; anchor.download = result.filename; anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
    } catch { setNote("Couldn't save this photo. Try again."); prefetched.current = null }
    finally { setBusy(false) }
  }

  return <div className={`grid gap-2 ${className}`}>
    <button type="button" aria-label="Save photo" disabled={busy} onPointerDown={prefetch} onClick={() => void save("photo")} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#C6FF00] px-5 font-semibold text-black disabled:opacity-60">
      <Download className="size-4" aria-hidden />{busy ? "Saving…" : "Save photo"}
    </button>
    <button type="button" disabled={busy} onClick={() => void save("compare")} className="inline-flex min-h-11 items-center justify-center rounded-full border border-[var(--line)] px-4 text-sm">Save before/after</button>
    {note ? <p role="status" className="text-sm">{note}</p> : null}
  </div>
}
