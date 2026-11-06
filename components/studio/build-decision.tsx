"use client"

import { useMemo, useState } from "react"
import type { RenderDTO } from "@/lib/dto"
import type { FitmentSpec } from "@/lib/fitment/types"
import {
  PREVIEW_FITMENT_DISCLAIMER,
  decisionSummaryLines,
  escapeSummary,
  modsForLook,
  samePhotoLooks,
  unresolvedFitment,
  type DecisionRender,
  type DecisionSummaryLook,
} from "@/lib/build-decision"

function asDecision(render: RenderDTO): DecisionRender {
  return {
    id: render.id,
    uploadId: render.uploadId,
    productId: render.productId,
    label: render.label,
    optionLabel: render.optionLabel,
    imageUrl: render.imageUrl,
    parentRenderId: render.parentRenderId,
  }
}

function printLines(lines: string[]) {
  const popup = window.open("", "_blank", "noopener,noreferrer")
  if (!popup) return
  const body = lines.map((line) => escapeSummary(line)).join("<br>")
  popup.document.write(`<!doctype html><title>Build decision</title><body style="font:16px sans-serif;padding:24px">${body}</body>`)
  popup.document.close()
  popup.focus()
  popup.print()
}

export function BuildDecision({
  renders,
  uploadId,
  spec,
}: {
  renders: RenderDTO[]
  uploadId: string
  spec: FitmentSpec | null
}) {
  const looks = useMemo(() => samePhotoLooks(renders.map(asDecision), uploadId), [renders, uploadId])
  const [picked, setPicked] = useState<string[] | null>(null)
  const [budgets, setBudgets] = useState<Record<string, string>>({})
  const livePicked = (picked ?? looks.slice(0, 2).map((look) => look.id)).filter((id) => looks.some((look) => look.id === id))
  if (looks.length < 2) return null

  const chosen = livePicked
    .map((id) => looks.find((look) => look.id === id))
    .filter((look): look is DecisionRender => Boolean(look))
    .slice(0, 2)

  function toggle(id: string) {
    setPicked((current) => {
      const live = (current ?? looks.slice(0, 2).map((look) => look.id)).filter((item) => looks.some((look) => look.id === item))
      if (live.includes(id)) return live.filter((item) => item !== id)
      const next = [...live, id]
      return next.length > 2 ? next.slice(-2) : next
    })
  }

  const cards = chosen.map((look) => {
    const mods = modsForLook(look.id, looks)
    return { look, mods, unresolved: unresolvedFitment(mods, spec), budget: budgets[look.id] ?? "" }
  })

  function summaryLooks(): DecisionSummaryLook[] {
    return cards.map((card) => ({
      mods: card.mods.map((mod) => ({ name: mod.name, option: mod.option })),
      budget: card.budget,
      unresolved: card.unresolved.map((check) => ({ label: check.label, state: check.state })),
    }))
  }

  function download() {
    const lines = decisionSummaryLines(summaryLooks())
    const canvas = document.createElement("canvas")
    canvas.width = 1200
    canvas.height = Math.max(640, 160 + lines.length * 28)
    const context = canvas.getContext("2d")
    if (!context) {
      printLines(lines)
      return
    }
    context.fillStyle = "#111111"
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.fillStyle = "#f5f5f5"
    context.font = "24px sans-serif"
    lines.forEach((line, index) => {
      context.fillText(line.slice(0, 90), 40, 60 + index * 28)
    })
    try {
      const href = canvas.toDataURL("image/png")
      const link = document.createElement("a")
      link.href = href
      link.download = "build-decision.png"
      link.click()
    } catch {
      printLines(lines)
    }
  }

  return (
    <section className="grid gap-3 rounded-2xl border p-3" aria-label="Build decision">
      <div>
        <h2 className="text-sm font-medium">Compare two looks</h2>
        <p className="mt-1 text-xs text-muted-foreground">Pick two renders of this photo. Budgets are numbers you enter.</p>
      </div>
      <ul className="grid gap-1">
        {looks.map((look) => (
          <li key={look.id}>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" checked={chosen.some((item) => item.id === look.id)} onChange={() => toggle(look.id)} />
              {look.label}{look.optionLabel ? ` · ${look.optionLabel}` : ""}
            </label>
          </li>
        ))}
      </ul>
      {cards.length === 2 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {cards.map((card) => (
            <article key={card.look.id} className="grid gap-2 rounded-xl border p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={card.look.imageUrl} alt="" className="aspect-[4/3] w-full rounded-lg bg-black object-contain" />
              <ul className="grid gap-1 text-sm" aria-label={`Mods for ${card.look.label}`}>
                {card.mods.map((mod) => (
                  <li key={`${card.look.id}-${mod.productId}`}>{mod.name}{mod.option ? ` · ${mod.option}` : ""}</li>
                ))}
              </ul>
              <label className="grid gap-1 text-sm">
                Your estimate
                <input
                  inputMode="decimal"
                  aria-label={`Your estimate for ${card.look.label}`}
                  className="h-11 rounded-lg border bg-background px-3"
                  value={card.budget}
                  placeholder="Your own number"
                  onChange={(event) => setBudgets((current) => ({ ...current, [card.look.id]: event.target.value }))}
                />
                <span className="text-xs text-muted-foreground">Your own estimate. My Custom Ride does not supply this price.</span>
              </label>
              {card.unresolved.length ? (
                <ul className="grid gap-1 text-xs text-muted-foreground" aria-label={`Unresolved fitment for ${card.look.label}`}>
                  {card.unresolved.map((check) => (
                    <li key={`${card.look.id}-${check.productId}-${check.id}`}>
                      {check.state === "missing" ? "Missing" : "Does not match"}: {check.label}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">No unresolved wheel checks.</p>
              )}
            </article>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Select two looks to compare them.</p>
      )}
      <button type="button" className="h-11 rounded-full border px-4 text-sm" disabled={cards.length !== 2} onClick={download}>
        Download summary
      </button>
      <p className="text-xs text-muted-foreground">{PREVIEW_FITMENT_DISCLAIMER}</p>
    </section>
  )
}
