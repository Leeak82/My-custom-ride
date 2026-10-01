export type LeadStatus = "sent" | "requested" | "saved"

export function leadStatus(routed: { emailed: boolean; shopSlug: string | null }): LeadStatus {
  if (routed.emailed) return "sent"
  if (routed.shopSlug) return "requested"
  return "saved"
}

export function leadStatusLabel(status: string) {
  if (status === "sent") return "Sent to the shop"
  if (status === "saved") return "Saved"
  return "Requested"
}
