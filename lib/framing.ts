import sharp from "sharp"

/**
 * Head-on photos are left-right symmetric, so a wheel face is barely visible.
 * Side and front-corner shots are not. Mean absolute difference of the two halves,
 * 0 = a mirror image.
 */
export async function looksHeadOn(image: Buffer) {
  const width = 96
  const height = 64
  const gray = await sharp(image).rotate().resize(width, height, { fit: "fill" }).grayscale().raw().toBuffer()
  let diff = 0
  let count = 0
  const y0 = Math.floor(height * 0.12)
  const y1 = Math.floor(height * 0.92)
  for (let y = y0; y < y1; y++) {
    for (let x = 0; x < width / 2; x++) {
      diff += Math.abs(gray[y * width + x] - gray[y * width + (width - 1 - x)])
      count += 1
    }
  }
  const symmetry = count ? diff / count : 255
  return { headOn: symmetry < 22, symmetry }
}
