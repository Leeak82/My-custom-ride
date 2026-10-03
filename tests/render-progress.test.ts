import { describe, expect, it } from "vitest"
import { formatElapsed, renderStageLabel, renderStagePercent, UNFINISHED_RENDER } from "@/lib/render-progress"

describe("render progress", () => {
  it("uses the server stage instead of the clock", () => {
    expect(renderStageLabel("preparing")).toBe("Preparing")
    expect(renderStageLabel("generating")).toBe("Generating")
    expect(renderStageLabel("checking")).toBe("Checking")
    expect(renderStageLabel("applying")).toBe("Applying")
    expect(renderStageLabel("saving")).toBe("Saving")
    expect(renderStageLabel("done")).toBe("Done")
    expect(renderStageLabel("retrying")).toBe("Reconnecting")
    expect(renderStagePercent("checking")).toBe(62)
    expect(renderStagePercent("done")).toBe(100)
    expect(formatElapsed(0)).toBe("0:00")
    expect(formatElapsed(65_000)).toBe("1:05")
    expect(UNFINISHED_RENDER).toBe("That render didn't finish. Try again")
  })
})