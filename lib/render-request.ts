import { z } from "zod"

export const renderRequestSchema = z.object({
  uploadId: z.string().trim().min(1).max(80),
  productId: z.string().trim().min(1).max(80),
  options: z.record(z.string(), z.unknown()).optional(),
  parentRenderId: z.string().trim().max(80).nullable().optional(),
  carLabel: z.string().trim().max(160).optional(),
  vehicle: z
    .object({
      year: z.number().int().nullable().optional(),
      make: z.string().trim().max(80).nullable().optional(),
      model: z.string().trim().max(80).nullable().optional(),
      trim: z.string().trim().max(120).nullable().optional(),
      body: z.string().trim().max(40).nullable().optional(),
      class: z.enum(["car", "motorcycle"]).nullable().optional(),
      listed: z.boolean().nullable().optional(),
    })
    .optional(),
  shopSlug: z.string().trim().max(80).nullable().optional(),
  photoKind: z.enum(["exterior", "interior"]).optional(),
  stack: z.boolean().optional(),
  clientRequestId: z.string().trim().min(8).max(80).optional(),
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
