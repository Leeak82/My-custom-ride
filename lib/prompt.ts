import { optionLabel, productTitle, type Product, type RenderOptions } from "@/lib/catalog"

const IDENTITY = [
  "Edit this photograph in place.",
  "Preserve the exact vehicle identity, camera angle, lens, background, lighting, shadows, license plate, badges, and body lines.",
  "Do not invent a different car, do not flip the view, and do not restyle the photo.",
  "Change only the requested part. Every other pixel should stay as close to the original as possible.",
].join(" ")

export function buildEditPrompt(input: {
  product: Product
  options: RenderOptions
  priorLabels?: string[]
  stricter?: boolean
  masked?: boolean
  reference?: boolean
  leak?: boolean
}) {
  const { product, options } = input
  const title = productTitle(product)
  const chosen = optionLabel(product, options)
  const lines = [IDENTITY]

  if (input.priorLabels?.length) {
    lines.push(
      `This photo already includes: ${input.priorLabels.join("; ")}. Keep those changes.`,
    )
  }

  if (product.category === "wheels") {
    lines.push(
      `Replace only the wheels with ${title}, finish ${options.finish}, size ${options.size}.`,
      `The wheel face is: ${product.visual}.`,
      "Keep the same tire position in the arches, the same camber, and the visible brake hardware.",
      "Do not change paint, wrap, glass, lights, stance, or the background.",
    )
  } else if (product.category === "wrap") {
    lines.push(
      `Change only the exterior paint to ${title}.`,
      `The film looks like: ${product.visual}. Hex reference ${product.hex ?? "n/a"} is a swatch, not a flat fill.`,
      "Keep panel gaps, badges, glass, lights, wheels, and the background. Reflections should follow the original body.",
    )
  } else if (product.category === "tint") {
    lines.push(
      `Tint only the glass to ${product.vlt}% VLT (${title}${options.film ? `, ${options.film}` : ""}).`,
      `The glass should look like: ${product.visual}.`,
      "Do not darken the paint, wheels, headlights, or sky. Lower VLT means darker glass.",
    )
  } else if (product.category === "stance") {
    const direction = (product.inches ?? 0) < 0 ? "lower" : "raise"
    lines.push(
      `${direction === "lower" ? "Lower" : "Lift"} the vehicle by about ${Math.abs(product.inches ?? 0)} inches, as a preview of ${title}.`,
      product.visual,
      "Keep the tires on the ground, the contact patches believable, and the body shape unchanged.",
      "Do not change wheels, paint, glass, or the background.",
    )
  } else {
    lines.push(
      `This is an interior photograph. Change only this part: ${title}${chosen ? ` (${chosen})` : ""}.`,
      product.visual,
      "Keep the dashboard layout, the view through the glass, and every part that was not requested.",
    )
  }

  if (input.reference) {
    lines.push(
      "A reference image of the catalog part is attached. Match its spoke count and face design.",
      "Use the finish named in this prompt. Do not copy the reference background, crop, or lighting.",
    )
  }
  if (input.masked) {
    lines.push(
      "A mask is attached. Edit only the fully transparent areas. Opaque mask pixels must remain identical to the source.",
    )
  }
  if (input.leak) {
    lines.push(
      "The previous attempt leaked outside the part. Badges, the license plate, lamps, and the background must match the original exactly.",
      "Repaint only the requested region, and make that change clearly visible.",
    )
  } else if (input.stricter) {
    lines.push(
      "The previous attempt did not change the requested part enough, or it changed too much else.",
      "Make the requested change clearly visible, and change nothing else.",
    )
  }

  return lines.join(" ")
}
