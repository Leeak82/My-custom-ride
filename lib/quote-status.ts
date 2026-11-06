export function shopIsApproved(shop: { active: boolean; approvalStatus: string | null }) {
  if (!shop.active) return false
  if (shop.approvalStatus === "rejected" || shop.approvalStatus === "pending") return false
  return shop.approvalStatus == null || shop.approvalStatus === "approved"
}

export function formatQuotePrice(cents: number) {
  return `$${(cents / 100).toFixed(2)}`
}

export function parseQuoteDraft(input: { price?: unknown; notes?: unknown; eta?: unknown }) {
  const text = String(input.price ?? "").trim().replace(/[$,\s]/g, "")
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return { ok: false as const, message: "Enter a price like 1250.00." }
  const priceCents = Math.round(Number(text) * 100)
  if (!Number.isFinite(priceCents) || priceCents < 0 || priceCents > 10_000_000) {
    return { ok: false as const, message: "Enter a price like 1250.00." }
  }
  const eta = String(input.eta ?? "").trim().slice(0, 80)
  if (!eta) return { ok: false as const, message: "Add an ETA." }
  const notes = String(input.notes ?? "").trim().slice(0, 500)
  return { ok: true as const, priceCents, eta, notes }
}

export function customerQuoteStatus(input: {
  status: string
  quote: { notes: string; eta: string; priceLabel?: string } | null
}) {
  if (input.quote) {
    return {
      state: "quoted" as const,
      label: "Quote ready",
      notes: input.quote.notes,
      eta: input.quote.eta,
      price: input.quote.priceLabel ?? "",
    }
  }
  if (input.status === "sent") return { state: "sent" as const, label: "Sent to the shop" }
  if (input.status === "saved") return { state: "saved" as const, label: "Saved" }
  return { state: "requested" as const, label: "Requested" }
}
