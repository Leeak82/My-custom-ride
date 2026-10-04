import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ openai: vi.fn(), gemini: vi.fn() }))
vi.mock("@/lib/ai/openai", () => ({ editWithOpenAI: mocks.openai }))
vi.mock("@/lib/ai/gemini", () => ({ editWithGemini: mocks.gemini }))

import { editOpenAIWithGeminiFallback } from "@/lib/ai/fallback"

describe("image provider fallback", () => {
  beforeEach(() => { vi.clearAllMocks(); process.env.GEMINI_API_KEY = "test-key" })
  it("calls Gemini once after an OpenAI quota error", async () => {
    mocks.openai.mockRejectedValueOnce(new Error("insufficient_quota"))
    mocks.gemini.mockResolvedValueOnce({ image: Buffer.from("gemini"), provider: "gemini", model: "gemini-2.5-flash-image", estimatedCostUsd: 0, demo: false })
    const result = await editOpenAIWithGeminiFallback({ image: Buffer.from("photo"), width: 100, height: 100, prompt: "edit" })
    expect(mocks.openai).toHaveBeenCalledTimes(1)
    expect(mocks.gemini).toHaveBeenCalledTimes(1)
    expect(result.provider).toBe("gemini")
  })
})
