"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Camera, Loader2, WandSparkles } from "lucide-react"
import { prepareUpload } from "@/components/studio/prepare-image"
import { STUDIO_DRAFT_KEY } from "@/lib/studio-draft"
import type { RenderOptions, VehicleQuery } from "@/lib/catalog"

type Recipe = {
  title: string
  carLabel: string | null
  vehicle: VehicleQuery | null
  parts: { productId: string; options: RenderOptions }[]
}

export function RemixLauncher({ token, recipe }: { token: string; recipe: Recipe }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function choose(file?: File) {
    if (!file) return
    setBusy(true)
    setError("")
    try {
      const prepared = await prepareUpload(file)
      const form = new FormData()
      form.set("file", prepared)
      form.set("kind", "exterior")
      const response = await fetch("/api/upload", { method: "POST", body: form })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error?.message || "Upload failed")
      const vehicle = recipe.vehicle
      const fields = {
        year: vehicle?.year ? String(vehicle.year) : "",
        make: vehicle?.make || "",
        model: vehicle?.model || "",
        trim: vehicle?.trim || "",
      }
      window.localStorage.setItem(STUDIO_DRAFT_KEY, JSON.stringify({
        step: 3,
        kind: "exterior",
        upload: body.upload,
        vehicle,
        vehicleConfirmed: Boolean(vehicle?.make && vehicle?.model),
        fields,
        mods: recipe.parts,
        carLabel: "",
        photoNote: `Remixing ${recipe.title}`,
      }))
      void fetch("/api/analytics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "referral_sent", props: { channel: "share" } }),
      }).catch(() => undefined)
      router.push("/studio")
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not start this remix.")
      setBusy(false)
    }
  }

  return (
    <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-5">
      <WandSparkles className="h-7 w-7" />
      <h2 className="mt-3 text-2xl font-bold">Try this look on your car</h2>
      <p className="mt-2 text-sm text-muted-foreground">We copy the build recipe, not the other owner’s photo. Add your own vehicle photo to continue.</p>
      <label className="mt-5 flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-foreground px-4 py-4 font-bold text-background">
        {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />}
        {busy ? "Preparing your build…" : "Choose my car photo"}
        <input className="sr-only" type="file" accept="image/*" capture="environment" disabled={busy} onChange={(event) => void choose(event.target.files?.[0])} />
      </label>
      {error ? <p className="mt-3 text-sm text-red-300">{error}</p> : null}
      <p className="mt-3 text-xs text-muted-foreground">Build reference: {token.slice(0, 8)}</p>
    </div>
  )
}
