import type { AffiliateLink } from "@/lib/affiliates"

export type CreditSnapshot = {
  freeAllowance: number
  freeRemaining: number
  paidCredits: number
  signedIn: boolean
}

export type QaReport = {
  inside: number
  outside: number
  retried: boolean
  passed: boolean
}

export type RenderDTO = {
  id: string
  category: string
  productId: string
  label: string
  optionLabel: string
  demo: boolean
  watermarked: boolean
  provider: string
  model: string
  costUsd: number
  attempts: number
  qa: QaReport
  shareToken: string | null
  imageUrl: string
  beforeUrl: string
  originalUrl: string
  createdAt: string
  carLabel: string | null
  shopSlug: string | null
  parentRenderId: string | null
  uploadId: string
  links: AffiliateLink[]
  phase: number
  priceNote: string | null
  about: string
}
