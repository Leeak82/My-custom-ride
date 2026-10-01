import { z } from "zod"

export const renderRequestSchema = z.object({
  uploadId: z.string().trim().min(1).max(80),
  productId: z.string().trim().min(1).max(80),
  options: z.record(z.string(), z.unknown()).optional(),
  parentRenderId: z.string().trim().max(80).nullable().optional(),
  carLabel: z.string().trim().max(160).optional(),
  shopSlug: z.string().trim().max(80).nullable().optional(),
  photoKind: z.enum(["exterior", "interior"]).optional(),
  stack: z.boolean().optional(),
})

export const detectRequestSchema = z.object({
  uploadId: z.string().trim().min(1).max(80),
})

export const assistantRequestSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(2000),
      }),
    )
    .max(12)
    .optional(),
  vehicle: z.unknown().nullable().optional(),
  zip: z.string().max(16).nullable().optional(),
  kind: z.enum(["exterior", "interior"]).nullable().optional(),
})
