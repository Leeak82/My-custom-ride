import fs from "fs"
import sharp from "sharp"
import { describe, expect, it } from "vitest"
import { editGate } from "@/lib/change-gate"
import { coverage } from "@/lib/segment"
import { getProduct, normalizeOptions, optionLabel, photoKindFor, productMatchesVehicle } from "@/lib/catalog"
import { buildEditPrompt } from "@/lib/prompt"
import { fitmentBadge } from "@/lib/fitment/badge"
import { lookupLocalFitment } from "@/lib/fitment"
import { mergeShops, findShops, type ShopHit } from "@/lib/shops"
import { parseTrims, bodyFromSpec } from "@/lib/vehicles/vpic"
import { bodyStyleFor, sampleFor } from "@/lib/vehicles/samples"
import { detectLocal } from "@/lib/vision/detect"
import { searchCatalog } from "@/lib/assistant/tools"

describe("vehicle catalog and fitment", () => {
  it("parses NHTSA trim rows and only offers a sample photo we actually have", () => {
    const trims = parseTrims({
      Results: [{ Specs: [{ Name: "Model", Value: "CIVIC LX 2DR COUPE" }] }],
    })
    expect(trims[0]?.body).toBe("coupe")
    expect(bodyFromSpec("CIVIC DX/LX/EX 4DR SEDAN")).toBe("sedan")
    expect(sampleFor("suv", "exterior")).toBeNull()
    expect(sampleFor(bodyStyleFor({ vehicleType: "truck", model: "1500" }), "exterior")?.src).toBe("/samples/ram-side.jpg")
    expect(sampleFor(bodyStyleFor({ vehicleType: "motorcycle", model: "MT-07" }), "exterior")?.src).toBe("/samples/motorcycle-mt07.jpg")
    expect(sampleFor("motorcycle", "exterior", "YZF-R1")?.src).toBe("/samples/motorcycle-r1.jpg")
    expect(sampleFor("motorcycle", "exterior", "YZF-R1")?.note).toContain("CC BY-SA 3.0")
  })

  it("hides a Type R lip on a base Civic and badges truck wheels as a mismatch", () => {
    const lip = getProduct("apr-fk8-lip")!
    expect(productMatchesVehicle(lip, { year: 2018, make: "Honda", model: "Civic" })).toBe(false)
    expect(productMatchesVehicle(lip, { year: 2018, make: "Honda", model: "Civic Type R" })).toBe(true)
    const civic = lookupLocalFitment({ year: 2018, make: "Honda", model: "Civic" })
    expect(civic?.source).toBe("estimated")
    expect(civic?.boltPattern).toBe("5x114.3")
    expect(fitmentBadge({ productId: "method-mr305", size: "18x9", spec: civic })?.status).toBe("wont")
    expect(fitmentBadge({ productId: "enkei-rpf1", size: "17x9", spec: civic })?.status).toBe("fits")
    expect(lookupLocalFitment({ year: 2018, make: "Honda", model: "S2000" })).toBeNull()
    const exhaust = getProduct("akrapovic-mt07-racing")!
    expect(productMatchesVehicle(exhaust, { year: 2022, make: "Yamaha", model: "MT-07", class: "motorcycle", listed: true })).toBe(true)
    expect(productMatchesVehicle(exhaust, { year: 2022, make: "Yamaha", model: "MT-07", class: "motorcycle", listed: false })).toBe(false)
    expect(productMatchesVehicle(exhaust, { make: "Yamaha", model: "MT-07", class: "motorcycle", listed: true })).toBe(false)
    expect(productMatchesVehicle(lip, { year: 2018, make: "Honda", model: "Civic Type R", listed: false })).toBe(false)
    expect(productMatchesVehicle(getProduct("factory-effex-rockstar-yz")!, { year: 2018, make: "Yamaha", model: "YZ250F", class: "motorcycle", listed: true })).toBe(false)
    expect(productMatchesVehicle(getProduct("puig-custom-ii")!, { year: 2022, make: "Yamaha", model: "MT-07", class: "motorcycle", listed: false })).toBe(true)
    expect(productMatchesVehicle(getProduct("puig-custom-ii")!, { year: 2018, make: "Honda", model: "Civic" })).toBe(false)
  })

  it("does not invent a make from the local photo guess", async () => {
    const image = await sharp({
      create: { width: 320, height: 200, channels: 3, background: { r: 180, g: 190, b: 210 } },
    })
      .jpeg()
      .toBuffer()
    const detection = await detectLocal(image)
    expect(detection.make).toBeNull()
    expect(detection.model).toBeNull()
    expect(detection.year).toBeNull()
    expect(detection.vehicleClass).toBeNull()
    expect(detection.source).toBe("local")
    const bikePrompt = buildEditPrompt({ product: getProduct("yoshimura-r77-mt07")!, options: {} })
    expect(bikePrompt).toContain("own motorcycle")
    expect(bikePrompt).not.toContain("owner's own car")
    expect(bikePrompt).toContain("Change only the exhaust")
  })

  it("keeps upholstery on the seats, the stitch, or the dash that was asked for", () => {
    const leather = getProduct("uph-katzkin-leather")!
    expect(photoKindFor(leather)).toBe("interior")
    expect(leather.priceNote).toContain("$2,195")
    const leatherPrompt = buildEditPrompt({
      product: leather,
      options: normalizeOptions(leather, { finish: "Tuscany", hex: "#C8102E" }),
    })
    expect(leatherPrompt).toContain("Tuscany")
    expect(leatherPrompt).toContain("#C8102E")
    expect(leatherPrompt).toContain("lighting")
    expect(leatherPrompt).toContain("door cards")
    const thread = getProduct("uph-katzkin-thread")!
    const threadPrompt = buildEditPrompt({
      product: thread,
      options: normalizeOptions(thread, { hex: "#F4F1EA" }),
    })
    expect(threadPrompt).toContain("#F4F1EA")
    expect(threadPrompt).toContain("Do not move the stitches")
    expect(threadPrompt).not.toContain("Reupholster only the existing seats")
    const dash = getProduct("uph-dash-2080-m12")!
    const dashPrompt = buildEditPrompt({ product: dash, options: normalizeOptions(dash) })
    expect(dashPrompt).toContain("matte")
    expect(dashPrompt).toContain("M12")
    expect(dashPrompt).toContain("reflections")
    const doors = getProduct("uph-katzkin-door-vinyl")!
    expect(buildEditPrompt({ product: doors, options: {} })).toContain("door-card")
    expect(getProduct("uph-alcantara-avant")?.priceNote).toContain("$127.71")
    expect(getProduct("uph-relicate-diamond")?.priceNote).toContain("$189")
  })

  it("paints only the caliper and keeps a custom hex and decal in the prompt", () => {
    const kit = getProduct("g2-caliper-paint")!
    expect(kit.priceNote).toContain("$84")
    const gold = buildEditPrompt({
      product: kit,
      options: normalizeOptions(kit, { finish: "Gold", text: "Wilwood" }),
    })
    expect(gold).toContain("visible brake caliper")
    expect(gold).toContain("rotors")
    expect(gold).toContain("pixel locked")
    expect(gold).toContain("#C6A15B")
    expect(gold).toContain("Wilwood")
    expect(gold).toContain("not a licensed badge")
    expect(gold).toContain("not Brembo gold")
    const custom = getProduct("caliper-custom")!
    const customOptions = normalizeOptions(custom, { hex: "#00ffaa", text: "StopTech" })
    expect(customOptions.hex).toBe("#00FFAA")
    expect(customOptions.text).toBe("StopTech")
    const customPrompt = buildEditPrompt({ product: custom, options: customOptions })
    expect(customPrompt).toContain("#00FFAA")
    expect(customPrompt).toContain("StopTech")
    expect(customPrompt).toContain("not a G2 stock-keeping unit")
    expect(getProduct("mgp-caliper-covers")?.priceNote).toContain("$249")
    expect(getProduct("caliper-brembo-style")?.priceNote).toContain("Screen swatch")
  })

  it("describes underglow, ground reflection, intensity, and night mode", () => {
    const kit = getProduct("opt7-aura")!
    expect(kit.priceNote).toContain("$114.99")
    const day = normalizeOptions(kit, { hex: "#22d3ee", intensity: "high" })
    expect(day.intensity).toBe("high")
    expect(day.night).toBe(false)
    const dayPrompt = buildEditPrompt({ product: kit, options: day })
    expect(dayPrompt).toContain("glow under the car")
    expect(dayPrompt).toContain("reflection")
    expect(dayPrompt).toContain("Intensity is high")
    expect(dayPrompt).toContain("#22D3EE")
    expect(dayPrompt).toContain("Do not turn the photo into night")
    expect(dayPrompt).toContain("laws vary by state")
    const night = normalizeOptions(kit, { hex: "#7C3AED", intensity: "low", night: true })
    const nightPrompt = buildEditPrompt({ product: kit, options: night })
    expect(nightPrompt).toContain("Night mode")
    expect(nightPrompt).toContain("dusk")
    expect(nightPrompt).toContain("Keep the car identical")
    expect(nightPrompt).toContain("Intensity is low")
    expect(optionLabel(kit, night)).toContain("night")
    expect(getProduct("xkglow-xkmax")?.priceNote).toContain("$341.99")
  })

  it("change-gates calipers and night mode, and leaves wheel edits unlimited", async () => {
    const side = fs.readFileSync("public/samples/ram-side.jpg")
    const meta = await sharp(side).metadata()
    const w = meta.width!
    const h = meta.height!
    const calipers = await editGate(side, w, h, getProduct("g2-caliper-paint")!, {})
    expect(calipers.limit).toBe(calipers.mask.edit)
    const caliperCover = coverage(calipers.mask.edit)
    expect(caliperCover).toBeGreaterThan(0.001)
    expect(caliperCover).toBeLessThan(0.08)
    const wheels = await editGate(side, w, h, getProduct("rays-te37")!, {})
    expect(wheels.limit).toBeNull()
    expect(caliperCover).toBeLessThan(coverage(wheels.mask.edit))
    const night = await editGate(side, w, h, getProduct("opt7-aura")!, { night: true, intensity: "medium", hex: "#7C3AED" })
    expect(night.mask.edit[0]).toBeGreaterThan(200)
    expect(night.mask.edit[Math.floor(h * 0.45) * w + Math.floor(w * 0.5)]).toBe(0)
    const day = await editGate(side, w, h, getProduct("opt7-aura")!, { night: false })
    expect(day.mask.edit[0]).toBe(0)
    expect(coverage(day.mask.edit)).toBeGreaterThan(0.005)
  })

  it("searches the real catalog and lists only partner shops without a Places key", async () => {
    const previous = process.env.GOOGLE_PLACES_API_KEY
    delete process.env.GOOGLE_PLACES_API_KEY
    const matches = await searchCatalog({ query: "RPF1", vehicle: { make: "Honda", model: "Civic", year: 2018 } })
    expect(matches.some((item) => item.productId === "enkei-rpf1")).toBe(true)
    expect(matches.every((item) => getProduct(item.productId))).toBe(true)
    const shops = await findShops({ zip: "78704", kind: "wheels" })
    expect(shops.source).toBe("partners")
    expect(shops.shops.map((shop) => shop.name)).toContain("Northline Tint & Wrap")
    expect(shops.shops.every((shop) => shop.source === "partner")).toBe(true)
    const bikes = await findShops({ zip: "78704", kind: "motorcycle" })
    expect(bikes.shops.map((shop) => shop.name)).not.toContain("Northline Tint & Wrap")
    expect(bikes.note).toContain("No businesses are invented")
    const upholstery = await findShops({ zip: "78704", kind: "upholstery" })
    expect(upholstery.shops.map((shop) => shop.name)).not.toContain("Northline Tint & Wrap")
    expect(upholstery.note).toContain("No businesses are invented")
    expect(upholstery.note.toLowerCase()).toContain("upholstery")
    const calipers = await findShops({ zip: "78704", kind: "calipers" })
    expect(calipers.shops.map((shop) => shop.name)).not.toContain("Northline Tint & Wrap")
    expect(calipers.note).toContain("No businesses are invented")
    expect(calipers.note.toLowerCase()).toContain("brake")
    const underglow = await findShops({ zip: "78704", kind: "underglow" })
    expect(underglow.shops.map((shop) => shop.name)).not.toContain("Northline Tint & Wrap")
    expect(underglow.note).toContain("No businesses are invented")
    expect(underglow.note.toLowerCase()).toContain("underglow")
    const extra: ShopHit = {
      id: "place",
      name: "Example Tire",
      address: "1 Main",
      city: null,
      kinds: ["wheels"],
      partner: false,
      source: "google-places",
      mapsUrl: null,
    }
    expect(mergeShops(shops.shops, [extra])[0]?.partner).toBe(true)
    if (previous) process.env.GOOGLE_PLACES_API_KEY = previous
  })
})
