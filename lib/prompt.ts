import { optionLabel, productTitle, type Product, type RenderOptions } from "@/lib/catalog"

const IDENTITY = [
  "Edit this photograph in place.",
  "Preserve the exact vehicle identity, camera angle, lens, background, lighting, shadows, license plate, badges, and body lines.",
  "Do not invent a different car, do not flip the view, and do not restyle the photo.",
  "Change only the requested part. Every other pixel should stay as close to the original as possible.",
  "This is the owner's own car: keep the same make, model, generation, trim, and color unless the color is the requested change.",
  "Keep the license plate text identical character for character (or keep it blurred if it is blurred), and keep the sun direction, cast shadows, and weather.",
].join(" ")

const BIKE_IDENTITY = [
  "Edit this photograph in place.",
  "Preserve the exact motorcycle identity, camera angle, lens, background, lighting, shadows, license plate, badges, and body lines.",
  "Do not invent a different motorcycle, do not flip the view, and do not restyle the photo.",
  "Change only the requested part. Every other pixel should stay as close to the original as possible.",
  "This is the owner's own motorcycle: keep the same make, model, generation, and color unless the color is the requested change.",
  "Keep the license plate text identical character for character (or keep it blurred if it is blurred), and keep the sun direction, cast shadows, and weather.",
].join(" ")

const BIKE_CATEGORIES = new Set([
  "exhaust",
  "mwheels",
  "graphics",
  "mlights",
  "mseats",
  "bars",
  "levers",
  "screen",
  "tank",
])

/**
 * Lift or drop, and by how much. Owner text ("3 inch lift", "2in drop") wins over the catalog sign,
 * so a custom or generic stance mod follows what the owner asked for.
 */
export function stanceRequest(product: Pick<Product, "inches">, options: Pick<RenderOptions, "text"> = {}) {
  const text = options.text?.toLowerCase() || ""
  const asksRaise = /\b(lift|lifted|raise|raised|level|leveling|leveled)\b/.test(text)
  const asksLower = /\b(drop|dropped|lower|lowered|slam|slammed)\b/.test(text)
  const catalog = product.inches ?? 0
  const direction: "raise" | "lower" = asksRaise ? "raise" : asksLower ? "lower" : catalog < 0 ? "lower" : "raise"
  const said = text.match(/(\d+(?:\.\d+)?)\s*(?:"|in\b|inch|inches|-inch)/)
  const parsed = said ? Number(said[1]) : NaN
  const inches = Number.isFinite(parsed) && parsed > 0 && parsed <= 12 ? parsed : Math.abs(catalog) || 2
  return { direction, inches, signed: direction === "lower" ? -inches : inches }
}

export function buildEditPrompt(input: {
  product: Product
  options: RenderOptions
  priorLabels?: string[]
  stricter?: boolean
  masked?: boolean
  reference?: boolean
  logoReference?: boolean
  leak?: boolean
}) {
  const { product, options } = input
  const title = productTitle(product)
  const chosen = optionLabel(product, options)
  const lines = [BIKE_CATEGORIES.has(product.category) ? BIKE_IDENTITY : IDENTITY]

  if (input.priorLabels?.length) {
    lines.push(
      `This photo already includes: ${input.priorLabels.join("; ")}. Keep those changes.`,
    )
  }

  if ((product.id.startsWith("generic-") || product.id.startsWith("custom-")) && product.category !== "stance" || product.category === "tires") {
    const note = options.text?.trim()
    lines.push(
      `Change only this requested modification: ${title}${chosen ? ` (${chosen})` : ""}.`,
      product.visual,
      note ? `The owner described it as: "${note}". Follow that description.` : "Do not invent extra parts.",
      options.hex ? `Use screen color ${options.hex}.` : "",
    )
    return lines.filter(Boolean).join(" ")
  }

  if (product.category === "wheels") {
    lines.push(
      `Replace only the wheels with ${title}, finish ${options.finish}, size ${options.size}.`,
      `The wheel face is: ${product.visual}.`,
      "Keep the current ride height and fender gap exactly, along with the same tire position in the arches, camber, and visible brake hardware.",
      "Do not change paint, wrap, glass, lights, current stance, or the background.",
    )
  } else if (product.category === "paint") {
    lines.push(
      `Respray only the painted body panels in ${title}${options.finish ? `, ${options.finish} finish` : ""}.`,
      `Target color ${options.hex || product.hex || "the chosen swatch"} is a screen swatch, not a flat fill.`,
      finishLine(options.finish),
      "Preserve the photograph's reflections, highlight shapes, sun direction, and shadows. The new color must follow the existing lighting.",
      "Do not recolor glass, lights, wheels, tires, trim, badges, or the license plate.",
      "This is a respray. Do not add film edges, seams, or a vinyl texture.",
    )
  } else if (product.category === "decal") {
    const lettering = options.text?.trim()
    lines.push(
      `Add only this decal: ${title}. Place it on the ${regionName(product.region)} and nowhere else.`,
      `Use color ${options.hex || product.hex || "the chosen color"}.`,
      lettering ? `The lettering is exactly: "${lettering}". Do not invent other words.` : "Do not add lettering.",
      product.visual,
      "Keep the panel's reflections and lighting. Do not respray the vehicle.",
    )
  } else if (product.category === "fleet") {
    lines.push(
      `Prepare the ${regionName(product.region)} for a logo that will be applied after this edit.`,
      "Do not draw a logo, wordmark, phone number, or website. Leave that panel clean and lit.",
      "Keep the photograph's reflections, highlight shapes, and shadows.",
      "Do not change wheels, glass, lights, badges, or the license plate.",
      product.visual,
    )
  } else if (product.category === "wrap") {
    lines.push(
      `Change only the exterior paint to ${title}.`,
      `The film looks like: ${product.visual}. Hex reference ${product.hex ?? "n/a"} is a swatch, not a flat fill.`,
      "Wrap every painted body panel, including body-colored mirror caps, bumpers, and door handles. Wrap only painted panels. Do not wrap or darken the windows, windshield, headlights, taillights, grille, plate, badges, black plastic trim, wheels, tires, or brakes; they stay exactly as they are.",
      "Keep panel gaps, badges, and the background. Keep the same sunlight and environment reflections on the body, adjusted for the new finish.",
    )
  } else if (product.category === "tint") {
    lines.push(
      `Tint only the side windows and the rear glass to ${product.vlt}% VLT (${title}${options.film ? `, ${options.film}` : ""}).`,
      `The glass should look like: ${product.visual}.`,
      options.visor
        ? "Also tint a narrow visor strip across the top of the windshield only. Leave the rest of the windshield clear."
        : "Do not tint the windshield. Leave the windshield clear, including the view through it.",
      "Do not darken the paint, wheels, headlights, or sky. Lower VLT means darker glass.",
      "Windshield tint is banned or limited to a small visor strip in many states, and side-window limits vary. This preview is not legal advice.",
    )
  } else if (product.category === "bodykit") {
    lines.push(
      `Add only this body piece: ${title}.`,
      product.visual,
      "Keep the same car, lamps, glass, wheels, and plate. Do not replace the bumper with a different vehicle's bumper.",
    )
  } else if (product.category === "lights") {
    lines.push(
      `Replace only the headlamp housings with ${title}.`,
      product.visual,
      "Keep the paint, grille shape, wheels, and plate. Do not change the car.",
    )
  } else if (product.category === "stance") {
    const { direction, inches } = stanceRequest(product, options)
    const note = options.text?.trim()
    lines.push(
      direction === "lower"
        ? `Show this same car on lowered suspension (${title}): the body sits about ${inches} inches lower, so the gap between the top of each tire and its wheel arch shrinks by that much.`
        : `Show this same vehicle lifted about ${inches} inches (${title}): the gap between the top of each tire and its wheel arch grows by that much.`,
      product.visual,
      note ? `The owner described it as: "${note}". Follow that description.` : "",
      direction === "lower"
        ? "Move the whole body straight down relative to the wheels: doors, fenders, bumpers, side skirts, mirrors, glass and roof all shift down together while the wheels and tires stay exactly where they are. After the edit, the fender lip sits only about a finger-width (1 inch) above the top of each tire, with no large dark gap left inside the wheel arch. The front lip and side skirts sit visibly closer to the pavement, and the shadow under the car gets thinner. This change must be obvious at a glance in a side-by-side comparison; a subtle or invisible drop is a failure."
        : `Raise the whole body and frame straight up by about ${inches} inches relative to the planted wheels. Make the lift unmistakable: leave about a hand-width or more between the tire tops and fender lips, increase ground clearance under the rocker panels, bumpers and bed, reveal realistic suspension hardware such as lift spacers or coilovers, longer shocks, frame and control arms behind the tires, and make the shadow under the vehicle visibly taller. A subtle or invisible lift is a failure in a side-by-side comparison. For this stance edit, "change only the requested part / every other pixel" means preserve the vehicle identity and background, not the body's vertical position.`,
      "Only the body moves vertically. The wheels and tires stay the same design and size and stay planted in the same spots on the ground. The body shape, paint, glass, badges, and plate are unchanged.",
      "Do not replace the car with another model, and do not change the background.",
    )
  } else if (product.category === "exhaust") {
    lines.push(
      `Change only the exhaust: ${title}.`,
      product.visual,
      "Leave the frame, swingarm, wheels, seat, tank, and plate exactly as they are.",
    )
  } else if (product.category === "mwheels") {
    lines.push(
      `Change only the wheel named in this request: ${title}.`,
      product.visual,
      "Keep the tire, the other wheel, the forks, and the swingarm. Do not change the motorcycle.",
    )
  } else if (product.category === "graphics") {
    lines.push(
      `Change only the graphics kit: ${title}.`,
      product.visual,
      "Keep the body shape, wheels, exhaust, seat, and plate. Do not repaint panels that the kit does not cover.",
    )
  } else if (product.category === "mlights") {
    lines.push(
      `Change only the lamps named in this request: ${title}.`,
      product.visual,
      "Keep the headlight shell, paint, and plate unless the part replaces that lamp.",
    )
  } else if (product.category === "mseats") {
    lines.push(
      `Change only the seat: ${title}.`,
      product.visual,
      "Keep the tank, tail, subframe, and plate. Do not change the riding position of the bars.",
    )
  } else if (product.category === "bars") {
    lines.push(
      `Change only the handlebar or risers: ${title}.`,
      product.visual,
      "Keep the controls, mirrors, tank, and front wheel. Do not convert clip-ons into a different bar unless this part is a handlebar.",
    )
  } else if (product.category === "levers") {
    lines.push(
      `Change only the lever: ${title}.`,
      product.visual,
      "Keep the bar, perch, mirror, and the rest of the motorcycle.",
    )
  } else if (product.region === "fairing") {
    lines.push(
      `Change only the tail fairing: ${title}.`,
      product.visual,
      "Keep the tank, seat, wheels, exhaust, and plate text.",
    )
  } else if (product.category === "screen") {
    lines.push(
      `Change only the windscreen: ${title}.`,
      product.visual,
      "Keep the headlight, bars, and body. Do not add a fairing the bike does not have.",
    )
  } else if (product.category === "tank") {
    lines.push(
      `Change only the tank pad: ${title}.`,
      product.visual,
      "Keep the tank paint, logos, seat, and bars.",
    )
  } else if (product.category === "calipers") {
    lines.push(...caliperLines(product, options, title))
  } else if (product.category === "underglow") {
    lines.push(...underglowLines(product, options, title))
  } else if (product.category === "upholstery") {
    lines.push(...upholsteryLines(product, options, title, chosen))
  } else if (product.category === "audio") {
    lines.push(...audioLines(product, title))
  } else {
    lines.push(
      `This is an interior photograph. Change only this part: ${title}${chosen ? ` (${chosen})` : ""}.`,
      product.visual,
      "Keep the dashboard layout, the view through the glass, and every part that was not requested.",
      "Keep the part in its real position (for a steering wheel, exactly where the current wheel is, same size and angle, mounted on the same column).",
      "For seat covers or upholstery, re-cover the existing seats only: keep each seat's exact shape, bolsters, headrests, stitching layout and position, and do not change the center console, armrest, or door cards.",
      "Match the cabin's real light, grain, and perspective. The requested part must look installed, not pasted on.",
    )
  }

  if (product.region === "seats") {
    lines.push(
      "Cover the entire seat surface on both front seats. Replace the center inserts, the plaid or patterned cloth, the bolsters, and both cushion tops so the original fabric does not show through on the driver cushion or the passenger cushion.",
      "The new material must be obvious on both front seats, with highlights that follow the existing cabin light.",
      "Do not leave a band of the original seat cloth. Do not change the dashboard, the center console, or the glass.",
    )
  }
  if (product.region === "steering") {
    lines.push(
      "Replace the steering wheel itself: the rim, the spokes, and the center. The new wheel must be obvious and photorealistic, on the same column, at the same size and angle.",
      "Do not leave the original wheel showing. Do not move the dashboard, the stalks, or the seats.",
    )
  }
  if (product.region === "trim") {
    lines.push(
      "Change the visible dash trim and door-sill trim to the requested finish so the difference is obvious. Leave the seats, the glass, and the steering wheel.",
    )
  }
  if (product.region === "shifter") {
    lines.push(
      "Replace only the shift knob with the requested knob. It must read as a real part on the existing shifter. Leave the console and the seats.",
    )
  }

  if (input.logoReference) {
    lines.push(
      "A logo file is attached as a placement reference only. Do not redraw the logo or any company text.",
    )
  } else if (input.reference) {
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

  return lines.filter(Boolean).join(" ")
}

/** The category-specific part of a prompt, without the shared identity preamble. Used for log previews. */
export function promptDetail(prompt: string) {
  for (const preamble of [IDENTITY, BIKE_IDENTITY]) {
    if (prompt.startsWith(preamble)) return prompt.slice(preamble.length).trim()
  }
  return prompt
}

function regionName(region: string) {
  const names: Record<string, string> = {
    stripes: "center stripe",
    hood: "hood",
    doors: "doors",
    quarter: "rear quarter",
    rear: "rear panel",
    fleet: "body",
    paint: "painted body",
  }
  return names[region] || region
}

function caliperLines(product: Product, options: RenderOptions, title: string) {
  const hex = options.hex || product.hex || "the chosen screen color"
  const word = options.text?.trim()
  const lines = [
    `Paint only the visible brake caliper behind the spokes in ${hex}: ${title}${options.finish ? `, ${options.finish}` : ""}.`,
    "Change only that caliper body. Keep the wheels, the rotors, the tires, the hubs, and every other pixel locked to the original photograph.",
    "Do not recolor the rim, the spoke faces, the rotor, or the lug nuts.",
    word
      ? `Paint only this word on the caliper: "${word}". Do not invent other words. The word is preview lettering, not a licensed badge, and painting it does not make the caliper that brand.`
      : "Do not add lettering, a logo, or a brand mark.",
  ]
  if (product.id === "g2-caliper-paint" && options.finish === "Gold") {
    lines.push("This Gold is a screen stand-in for G2's standard Gold. It is not Brembo gold.")
  }
  if (product.id === "caliper-brembo-style") {
    lines.push("The color is a screen approximation people mean by a Brembo-style gold caliper. It is not a Brembo part and not a G2 formula.")
  }
  if (product.id === "caliper-custom") {
    lines.push("The hex is a screen color, not a paint formula and not a G2 stock-keeping unit.")
  }
  lines.push("If the caliper is not visible through the spokes, do not invent one on the fender or the rim.")
  return lines
}

function underglowLines(product: Product, options: RenderOptions, title: string) {
  const hex = options.hex || product.hex || "the chosen color"
  const level = options.intensity || "medium"
  const strength =
    level === "low"
      ? "Intensity is low: a faint glow that dies out within a short distance of the rocker."
      : level === "high"
        ? "Intensity is high: a strong glow under the car, still falling off before the edge of the frame."
        : "Intensity is medium: a clear glow under the car and a softer reflection on the ground."
  return [
    `Add underglow in color ${hex}: ${title}.`,
    strength,
    "Render a realistic glow under the car and the colored reflection of that glow on the pavement directly beneath the rockers. Keep the glow off the grass, the wheels, and the paint.",
    "Do not recolor the paint, wheels, rotors, glass, lamps, badges, or the license plate.",
    options.night
      ? "Night mode: set a balanced dusk exposure, not a black frame. Keep the car identical, including paint, wheels, glass, badges, and the plate. Only the surroundings and the ground glow may change."
      : "Keep the existing daylight on the car and the sky. Do not turn the photo into night.",
    "Underglow laws vary by state. This preview is not legal advice.",
    product.visual,
  ]
}

function upholsteryLines(product: Product, options: RenderOptions, title: string, chosen: string) {
  const stitch = options.hex ? `Stitch color ${options.hex} is a screen swatch, not a brand color name.` : ""
  const light =
    "Preserve the cabin lighting, the sunlight, and the reflections in the glass. Do not recolor the view through the windshield."
  if (product.region === "headliner") {
    const stars = product.id === "uph-starlight-sedan"
    return [
      stars
        ? `Add fiber-optic points in the headliner only: ${title}.`
        : `Change only the headliner fabric: ${title}${chosen ? ` (${chosen})` : ""}.`,
      product.visual,
      stars
        ? "Keep the existing headliner shape and color except for the points of light. Do not replace the fabric unless it is already the requested material."
        : "Keep the headliner shape, grab handles, dome lights, and sun visors where they are.",
      "Do not reupholster the seats, door cards, dash, carpet, or floor.",
      "Do not add a box, a star field on the seats, or a change to the glass.",
      light,
    ]
  }
  if (product.region === "floor" || product.region === "carpet") {
    return [
      `Change only the floor covering: ${title}${chosen ? ` (${chosen})` : ""}.`,
      product.visual,
      chosen ? `${chosen} is a screen stand-in for that color name, not a dye lot.` : "",
      "Keep the seats, console, pedals, and seat rails in place.",
      "Do not reupholster the seats, door cards, dash, or headliner.",
      "Do not add a subwoofer box.",
      light,
    ].filter(Boolean)
  }
  if (product.region === "doorcards") {
    return [
      `Change only the door-card upholstery: ${title}${chosen ? ` (${chosen})` : ""}.`,
      product.visual,
      "Keep the switches, handles, armrest shape, and speakers in place.",
      "Do not reupholster the seats or the dash.",
      light,
    ]
  }
  if (product.region === "dash") {
    return [
      `Wrap only the dashboard top: ${title}${chosen ? ` (${chosen})` : ""}.`,
      product.visual,
      "Use a matte film so the windshield does not gain a mirror.",
      "The new dash material must be obvious across the dashboard top, still matte in the existing light.",
      "Keep the vents, screen, steering wheel, and every reflection that is not on the dash skin.",
      light,
    ]
  }
  if (product.region === "stitch") {
    return [
      `Change only the existing stitch thread color to ${options.hex || "the chosen screen color"}: ${title}.`,
      product.visual,
      stitch,
      "Do not move the stitches, and do not reupholster the seat material, bolsters, or inserts.",
      "Keep the door cards, dash, headliner, and wheel.",
      light,
    ]
  }
  if (product.region === "diamond") {
    return [
      `Add a diamond stitch on the seat inserts only: ${title}.`,
      product.visual,
      stitch,
      "Keep each seat's shape, bolsters, and headrests. Do not restitch the bolsters unless they already have a diamond.",
      "Keep the door cards, dash, headliner, and wheel.",
      light,
    ]
  }
  if (product.region === "inserts") {
    return [
      `Add perforated inserts in the center of the existing seats only: ${title}.`,
      product.visual,
      "Keep the bolsters, stitch layout, and seat shape. Perforation is a field of small holes, not a new seat.",
      "Keep the door cards, dash, headliner, and wheel.",
      light,
    ]
  }
  return [
    `Reupholster only the existing seats in ${title}${chosen ? ` (${chosen})` : ""}.`,
    product.visual,
    stitch,
    "Keep each seat's exact shape, bolsters, and headrests.",
    product.stitch
      ? "Recolor the existing stitches to the screen stitch color. Do not move them."
      : "Keep the existing stitch layout and stitch color.",
    "Do not change the center console, armrest, door cards, dash, or headliner.",
    light,
  ]
}

function audioLines(product: Product, title: string) {
  return [
    `Place only this subwoofer enclosure in the visible trunk, hatch, or cab cargo area: ${title}.`,
    product.visual,
    product.about,
    "Keep the seats, dash, headliner, door cards, glass, badges, and lighting unchanged.",
    "Do not recolor the carpet except where the box covers it, and do not move the seats to make room.",
    "If the photo does not show a trunk, a cargo floor, or the space behind or under a seat, do not invent one and do not put the box on a seat or the dash.",
    "Do not add a logo that the product page does not describe.",
  ]
}

function finishLine(finish?: string) {
  if (finish === "metallic") return "Metallic finish: show flake inside the existing highlights."
  if (finish === "pearl") return "Pearl finish: a slight color shift inside the existing highlights."
  if (finish === "matte") return "Matte finish: low sheen, but reflections remain as soft shapes in the same places."
  if (finish === "chameleon") return "Chameleon, color-shift finish: the hue changes between facing and glancing angles. The lighting stays."
  if (finish === "candy") return "Candy finish: a transparent color over a metallic base. Reflections stay sharp."
  return "Gloss finish: keep sharp reflections in the same places."
}
