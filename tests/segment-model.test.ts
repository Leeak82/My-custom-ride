import { describe, expect, it } from "vitest"
import { SEGMENT_MEMORY_LIMIT, segmentationAllowed } from "@/lib/segment-model"

describe("segmentation model memory gate", () => {
  it("stays off on a 512Mi instance unless it is forced on", () => {
    expect(segmentationAllowed({ memoryLimit: 512 * 1024 * 1024 })).toBe(false)
    expect(segmentationAllowed({ memoryLimit: SEGMENT_MEMORY_LIMIT })).toBe(false)
    expect(segmentationAllowed({ flag: "1", memoryLimit: 512 * 1024 * 1024 })).toBe(true)
    expect(segmentationAllowed({ flag: "0", memoryLimit: 8 * 1024 * 1024 * 1024 })).toBe(false)
  })

  it("stays off when the process is already near the cap", () => {
    expect(segmentationAllowed({ memoryLimit: 1024 * 1024 * 1024, rss: 200 * 1024 * 1024 })).toBe(false)
    expect(segmentationAllowed({ memoryLimit: 8 * 1024 * 1024 * 1024, rss: 400 * 1024 * 1024 })).toBe(true)
  })
})
