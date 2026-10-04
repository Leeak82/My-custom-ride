import { afterEach, describe, expect, it, vi } from "vitest"
vi.mock("@/lib/ai/openai", () => ({ editWithOpenAI: vi.fn() }))
vi.mock("@/lib/ai/gemini", () => ({ editWithGemini: vi.fn() }))
import { editWithOpenAI } from "@/lib/ai/openai"
import { editWithGemini } from "@/lib/ai/gemini"
import { editWithProviderFallback } from "@/lib/ai/image-provider"

afterEach(() => { vi.restoreAllMocks(); delete process.env.GEMINI_API_KEY })
describe("image provider fallback", () => {
  it("calls Gemini after an OpenAI quota error", async () => {
    process.env.GEMINI_API_KEY = "test-key"
    vi.mocked(editWithOpenAI).mockRejectedValueOnce(new Error("insufficient_quota"))
    vi.mocked(editWithGemini).mockResolvedValueOnce({ image: Buffer.from("x"), provider: "gemini", model: "gemini-2.5-flash-image", estimatedCostUsd: 0, demo: false })
    const result = await editWithProviderFallback({ image: Buffer.from("photo"), width: 800, height: 600, prompt: "edit" })
    expect(editWithGemini).toHaveBeenCalledOnce()
    expect(result.provider).toBe("gemini")
  })
})
