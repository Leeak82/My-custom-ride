import { describe, expect, it } from "vitest"
import { formatElapsed, renderProgressPercent, renderStageLabel, UNFINISHED_RENDER } from "@/lib/render-progress"

describe("render progress", () => {
  it("walks the stage labels and keeps a clock", () => {
    expect(renderStageLabel(0)).toBe("Uploading")
    expect(renderStageLabel(2_000)).toBe("Uploading")
    expect(renderStageLabel(3_000)).toBe("Building your look")
    expect(renderStageLabel(20_000)).toBe("Adding details")
    expect(renderStageLabel(40_000)).toBe("Almost done")
    expect(formatElapsed(0)).toBe("0:00")
    expect(formatElapsed(65_000)).toBe("1:05")
    expect(renderProgressPercent(0)).toBe(8)
    expect(renderProgressPercent(60_000)).toBe(92)
    expect(renderProgressPercent(180_000)).toBe(92)
    expect(UNFINISHED_RENDER).toBe("That render didn't finish. Try again")
  })
})