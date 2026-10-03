import type { Product, RenderOptions } from "@/lib/catalog"
import type { EditMask } from "@/lib/mask"
import { coverage, detectEditMask, groundMask, lowerVehicleMask, nightMask, tintMask } from "@/lib/segment"

/**
 * Live compositing passes `limit` only for calipers and underglow.
 * Other categories keep the existing whole-image change gate.
 */
export async function editGate(
  image: Buffer,
  width: number,
  height: number,
  product: Product,
  options: RenderOptions = {},
): Promise<{ mask: EditMask; limit: Uint8Array | null }> {
  if (product.category === "calipers") {
    const mask = await lowerVehicleMask(image, width, height)
    return { mask, limit: mask.edit }
  }
  if (product.category === "tint") {
    const mask = await tintMask(image, width, height, Boolean(options.visor))
    return { mask, limit: mask.edit }
  }
  if (product.category === "underglow") {
    const mask = options.night
      ? await nightMask(image, width, height)
      : await groundMask(image, width, height)
    return { mask, limit: mask.edit }
  }
  const mask = await detectEditMask(image, width, height, product.region || product.category)
  const cabin = product.category === "interior" || product.category === "upholstery"
  const cover = coverage(mask.edit)
  return { mask, limit: cabin && cover >= 0.02 && cover <= 0.62 ? mask.edit : null }
}
