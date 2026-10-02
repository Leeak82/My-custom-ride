import { createHash } from "crypto"
import { prisma } from "@/lib/db"
import type { RenderOptions } from "@/lib/catalog"
import type { OutputTier } from "@/lib/plans"

const MAX_BYTES = 4 * 1024 * 1024

export function photoHash(bytes: Buffer) {
  return createHash("sha256").update(bytes).digest("hex")
}

export function renderCacheKey(input: {
  photoHash: string
  vehicle?: { year?: number | null; make?: string | null; model?: string | null; trim?: string | null } | null
  productId: string
  options: RenderOptions
  tier: OutputTier
  photoKind: string
}) {
  const vehicle = [input.vehicle?.year ?? "", fold(input.vehicle?.make), fold(input.vehicle?.model), fold(input.vehicle?.trim)].join("|")
  const body = [input.photoHash, vehicle, input.productId, stable(input.options), input.tier, input.photoKind].join("\n")
  return createHash("sha256").update(body).digest("hex")
}

export async function readRenderCache(cacheKey: string) {
  const row = await prisma.renderCache.findUnique({ where: { cacheKey } })
  if (!row?.bytes?.length) return null
  return {
    bytes: Buffer.from(row.bytes),
    width: row.width,
    height: row.height,
    provider: row.provider,
    model: row.model,
    demo: row.demo,
  }
}

export async function saveRenderCache(input: {
  cacheKey: string
  bytes: Buffer
  width: number
  height: number
  provider: string
  model: string
  demo: boolean
}) {
  if (!input.bytes.length || input.bytes.length > MAX_BYTES) return
  await prisma.renderCache.upsert({
    where: { cacheKey: input.cacheKey },
    create: {
      cacheKey: input.cacheKey,
      bytes: new Uint8Array(input.bytes),
      width: input.width,
      height: input.height,
      provider: input.provider,
      model: input.model,
      demo: input.demo,
    },
    update: {},
  })
}

function fold(value?: string | null) {
  return (value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "")
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => stable(item)).join(",")}]`
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${key}:${stable((value as Record<string, unknown>)[key])}`)
      .join(",")}}`
  }
  return JSON.stringify(value ?? null)
}
