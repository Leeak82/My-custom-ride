import { getProduct, type Product } from "@/lib/catalog"
import { catalogWheelFit, fitmentBadge } from "@/lib/fitment/badge"
import type { FitmentCheck, FitmentSpec } from "@/lib/fitment/types"

export const PREVIEW_FITMENT_DISCLAIMER =
  "Previews are not fitment confirmation. Previews are AI renders. Always confirm fitment with your shop."

export type DecisionRender = {
  id: string
  uploadId: string
  productId: string
  label: string
  optionLabel: string
  imageUrl: string
  parentRenderId: string | null
}

export function samePhotoLooks<T extends { id: string; uploadId: string }>(renders: T[], uploadId: string) {
  const seen = new Set<string>()
  const rows: T[] = []
  for (const render of renders) {
    if (render.uploadId !== uploadId || seen.has(render.id)) continue
    seen.add(render.id)
    rows.push(render)
  }
  return rows
}

export function modsForLook(id: string, renders: DecisionRender[]) {
  const byId = new Map(renders.map((render) => [render.id, render]))
  const chain: DecisionRender[] = []
  const seen = new Set<string>()
  let current = byId.get(id)
  while (current && !seen.has(current.id) && chain.length < 8) {
    seen.add(current.id)
    chain.push(current)
    current = current.parentRenderId ? byId.get(current.parentRenderId) : undefined
  }
  return chain.reverse().map((render) => ({
    productId: render.productId,
    name: render.label,
    option: render.optionLabel,
    size: render.optionLabel.match(/\d+(?:\.\d+)?x\d+(?:\.\d+)?/)?.[0] ?? null,
  }))
}

export type UnresolvedCheck = FitmentCheck & { productId: string; verdict?: "wont" }

export function unresolvedFitment(
  mods: { productId: string; size: string | null }[],
  spec: FitmentSpec | null,
  lookup: (id: string) => Product | null = getProduct,
) {
  const rows: UnresolvedCheck[] = []
  for (const mod of mods) {
    const product = lookup(mod.productId)
    if (!product || product.category !== "wheels") continue
    if (!spec || spec.source === "none" || !spec.boltPattern) {
      rows.push({
        id: "bolt",
        label: "Fitment record",
        state: "missing",
        note: "no fitment record for this vehicle.",
        productId: product.id,
      })
      continue
    }
    const badge = fitmentBadge({ productId: product.id, size: mod.size, spec, wheel: catalogWheelFit(product) })
    if (!badge) continue
    if (badge.status === "wont") {
      rows.push({
        id: "bore",
        label: "Won't fit",
        state: "mismatch",
        note: badge.detail,
        productId: product.id,
        verdict: "wont",
      })
    }
    for (const check of badge.checks) {
      if (check.state === "pass") continue
      rows.push({ ...check, productId: product.id })
    }
  }
  return rows
}

export function fitmentCheckLine(check: UnresolvedCheck) {
  if (check.verdict === "wont") return "Won't fit"
  if (check.state === "missing") return `Missing: ${check.label}`
  return `Does not match: ${check.label}`
}

export type DecisionSummaryLook = {
  mods: { name: string; option: string }[]
  budget: string
  unresolved: { label: string; state: string }[]
}

export function decisionSummaryLines(looks: DecisionSummaryLook[]) {
  const lines = ["Build decision", ""]
  looks.forEach((look, index) => {
    lines.push(`Look ${index + 1}`)
    if (!look.mods.length) lines.push("Mods: none listed")
    for (const mod of look.mods) lines.push(`Mod: ${mod.name}${mod.option ? ` (${mod.option})` : ""}`)
    lines.push(look.budget.trim() ? `Your estimate: ${look.budget.trim()}` : "Your estimate: not entered")
    if (!look.unresolved.length) lines.push("Unresolved fitment: none")
    for (const check of look.unresolved) lines.push(`Unresolved fitment (${check.state}): ${check.label}`)
    lines.push("")
  })
  lines.push(PREVIEW_FITMENT_DISCLAIMER)
  return lines
}

export function escapeSummary(value: string) {
  return value.replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char] ?? char)
}
