import { describe, expect, it, vi } from "vitest"
import { cacheUsesHd, defaultRenderQuality, readDeviceQuality, resolveRenderHd, withHdFallback } from "@/lib/render-quality"
import { renderOutput } from "@/lib/plans"

describe("render quality", () => {
  it("defaults to SD on a low-end device or a slow connection", () => {
    expect(defaultRenderQuality({ deviceMemory: 4, hardwareConcurrency: 8 })).toBe("sd")
    expect(defaultRenderQuality({ deviceMemory: 8, hardwareConcurrency: 2 })).toBe("sd")
    expect(defaultRenderQuality({ deviceMemory: 8, hardwareConcurrency: 8, effectiveType: "3g" })).toBe("sd")
    expect(defaultRenderQuality({ deviceMemory: 8, hardwareConcurrency: 8, effectiveType: "2g" })).toBe("sd")
    expect(defaultRenderQuality({ deviceMemory: 8, hardwareConcurrency: 8, saveData: true })).toBe("sd")
    expect(defaultRenderQuality({ deviceMemory: 8, hardwareConcurrency: 8, downlink: 1 })).toBe("sd")
    expect(defaultRenderQuality({ deviceMemory: 8, hardwareConcurrency: 8, effectiveType: "4g", downlink: 10 })).toBe("hd")
    expect(defaultRenderQuality({})).toBe("hd")
  })

  it("reads the navigator hints when they exist", () => {
    expect(
      readDeviceQuality({
        deviceMemory: 2,
        hardwareConcurrency: 8,
        connection: { effectiveType: "4g", saveData: false, downlink: 10 },
      }),
    ).toBe("sd")
    expect(readDeviceQuality({})).toBe("hd")
  })

  it("keeps HD inside the existing entitlement and does not change the credit tier prices", () => {
    expect(resolveRenderHd({ entitledHd: false, choice: "hd" })).toBe(false)
    expect(resolveRenderHd({ entitledHd: true, choice: "sd" })).toBe(false)
    expect(resolveRenderHd({ entitledHd: true, choice: "hd" })).toBe(true)
    expect(resolveRenderHd({ entitledHd: true, choice: null })).toBe(true)
    expect(resolveRenderHd({ entitledHd: false, choice: null })).toBe(false)
    expect(renderOutput(false).quality).toBe("medium")
    expect(renderOutput(true).quality).toBe("high")
    expect(cacheUsesHd({ planHd: true, introRemaining: 0, choice: "sd" })).toBe(false)
    expect(cacheUsesHd({ planHd: true, introRemaining: 0, choice: undefined })).toBe(true)
    expect(cacheUsesHd({ planHd: true, introRemaining: 3, choice: "hd" })).toBe(false)
    expect(cacheUsesHd({ planHd: false, introRemaining: 0, choice: "hd" })).toBe(false)
  })

  it("retries once at SD when HD fails, and does not retry an SD failure", async () => {
    const run = vi.fn(async (hd: boolean) => {
      if (hd) throw new Error("hd failed")
      return "phone"
    })
    const saved = await withHdFallback(true, run)
    expect(saved).toEqual({ value: "phone", hd: false, fellBack: true })
    expect(run).toHaveBeenCalledTimes(2)
    await expect(withHdFallback(false, async () => {
      throw new Error("sd failed")
    })).rejects.toThrow("sd failed")
    const aborted = vi.fn(async () => true)
    await expect(withHdFallback(true, async () => {
      throw new Error("hd failed")
    }, aborted)).rejects.toThrow("hd failed")
    expect(aborted).toHaveBeenCalledOnce()
  })
})
