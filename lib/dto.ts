import type { AffiliateLink } from "@/lib/affiliates"

export type CreditSnapshot = {
  signedIn: boolean
  unlimited: boolean
  introAllowance: number
  introRemaining: number
  planId: string | null
  planName: string | null
  interval: string | null
  status: string | null
  planAllowance: number
  planRemaining: number
  topupRemaining: number
  bonusRemaining: number
  rendersRemaining: number
  variants: 1 | 2
  hd: boolean
  priority: boolean
  logo: boolean
  commercial: boolean
  periodEnd: string | null
  demoBilling: boolean
  cancelAtPeriodEnd: boolean
  deviceId: string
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
  outputTier?: "phone" | "hd" | null
}
