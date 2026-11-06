import { z } from "zod"

const logoPlacementSchema = z.object({
  x: z.number().finite().min(0).max(1),
  y: z.number().finite().min(0).max(1),
  scale: z.number().finite().min(0.6).max(1.4),
  rotation: z.number().finite().min(-180).max(180),
})

const renderOptionsSchema = z.record(z.string(), z.unknown()).and(z.object({ logoPlacement: logoPlacementSchema.optional() }).passthrough())

export const renderRequestSchema = z.object({
  uploadId: z.string().trim().min(1).max(80),
  productId: z.string().trim().min(1).max(80),
  options: renderOptionsSchema.optional(),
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
  quality: z.enum(["sd", "hd"]).optional(),
  sharePublic: z.boolean().optional(),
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
