import { describe, expect, it } from "vitest"
import { fitmentBadge } from "@/lib/fitment/badge"
import type { FitmentSpec } from "@/lib/fitment/types"

const civic: FitmentSpec = {
  source: "wheel-size",
  boltPattern: "5x114.3",
  centerBore: 64.1,
  diameters: [16],
  plusDiameters: [18],
  offsetMin: 40,
  offsetMax: 50,
  widthMin: 7,
  widthMax: 9,
  tireSizes: ["215/55R16"],
  plusTireSizes: ["225/40R18"],
  trim: "LX",
  note: "",
}

describe("wheel fitment honesty", () => {
  it("says Fits only when bolt pattern, center bore, diameter, width, and offset all pass", () => {
    const badge = fitmentBadge({
      productId: "enkei-rpf1",
      size: "16x8",
      spec: civic,
      wheel: { centerBore: 73.1, offset: 45 },
    })
    expect(badge?.status).toBe("fits")
    expect(badge?.label).toBe("Fits")
    expect(badge?.checks.map((check) => [check.id, check.state])).toEqual([
      ["bolt", "pass"],
      ["bore", "pass"],
      ["diameter", "pass"],
      ["width", "pass"],
      ["offset", "pass"],
    ])
  })

  it("keeps a partial label and lists passed and missing checks when clearance is unknown", () => {
    const badge = fitmentBadge({ productId: "enkei-rpf1", size: "16x8", spec: civic })
    expect(badge?.status).toBe("partial")
    expect(badge?.label).toBe("Bolt pattern and size match, clearance not verified")
    expect(badge?.checks.filter((check) => check.state === "pass").map((check) => check.id)).toEqual(["bolt", "diameter", "width"])
    expect(badge?.checks.filter((check) => check.state === "missing").map((check) => check.id)).toEqual(["bore", "offset"])
    expect(badge?.label).not.toBe("Fits")
  })

  it("does not call an unknown drilling a spacer or adapter fix", () => {
    const badge = fitmentBadge({ productId: "not-in-the-drilling-list", size: "16x8", spec: civic })
    expect(badge?.status).toBe("partial")
    expect(badge?.label).toBe("Bolt pattern not listed, clearance not verified")
    expect(badge?.checks.find((check) => check.id === "bolt")?.state).toBe("missing")
    expect(`${badge?.label} ${badge?.detail}`.toLowerCase()).not.toMatch(/spacer|adapter/)
  })

  it("marks a known drilling mismatch as Won't fit", () => {
    const badge = fitmentBadge({ productId: "method-mr305", size: "16x8", spec: civic, wheel: { centerBore: 73.1, offset: 45 } })
    expect(badge?.status).toBe("wont")
    expect(badge?.label).toBe("Won't fit")
    expect(badge?.checks.find((check) => check.id === "bolt")?.state).toBe("mismatch")
    expect(`${badge?.label} ${badge?.detail}`.toLowerCase()).not.toMatch(/spacer|adapter/)
  })

  it("marks a wheel bore smaller than the hub as Won't fit", () => {
    const badge = fitmentBadge({
      productId: "enkei-rpf1",
      size: "16x8",
      spec: civic,
      wheel: { centerBore: 60, offset: 45 },
    })
    expect(badge?.status).toBe("wont")
    expect(badge?.checks.find((check) => check.id === "bore")?.state).toBe("mismatch")
  })
})
