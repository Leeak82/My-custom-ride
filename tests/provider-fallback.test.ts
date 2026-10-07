import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ openai: vi.fn(), gemini: vi.fn() }))
vi.mock("@/lib/ai/openai", () => ({ editWithOpenAI: mocks.openai }))
vi.mock("@/lib/ai/gemini", () => ({ editWithGemini: mocks.gemini }))

import { editOpenAIWithGeminiFallback, ImageProviderError } from "@/lib/ai/fallback"

describe("image provider fallback", () => {
  beforeEach(() => { vi.resetAllMocks(); process.env.GEMINI_API_KEY = "test-key"; delete process.env.GOOGLE_API_KEY })
  it("calls Gemini once after an OpenAI quota error", async () => {
    mocks.openai.mockRejectedValueOnce(new Error("insufficient_quota"))
    mocks.gemini.mockResolvedValueOnce({ image: Buffer.from("gemini"), provider: "gemini", model: "gemini-2.5-flash-image", estimatedCostUsd: 0, demo: false })
    const result = await editOpenAIWithGeminiFallback({ image: Buffer.from("photo"), width: 100, height: 100, prompt: "edit" })
    expect(mocks.openai).toHaveBeenCalledTimes(1)
    expect(mocks.gemini).toHaveBeenCalledTimes(1)
    expect(result.provider).toBe("gemini")
  })
  it("does not call Gemini for a moderation/400 error", async () => {
    mocks.openai.mockRejectedValueOnce(new Error("OpenAI edit failed (400): moderation blocked"))
    await expect(editOpenAIWithGeminiFallback({ image: Buffer.from("photo"), width: 100, height: 100, prompt: "edit" })).rejects.toThrow("400")
    expect(mocks.gemini).not.toHaveBeenCalled()
  })

  it("throws ImageProviderError when OpenAI 429 and Gemini 429 both fail", async () => {
    mocks.openai.mockRejectedValue(new Error("OpenAI edit failed (429)"))
    mocks.gemini.mockRejectedValueOnce(new Error("Gemini edit failed (429)"))
    await expect(editOpenAIWithGeminiFallback({ image: Buffer.from("photo"), width: 100, height: 100, prompt: "edit" })).rejects.toBeInstanceOf(ImageProviderError)
    expect(mocks.gemini).toHaveBeenCalledTimes(1)
  })

  it("falls back when OpenAI fetch failed twice", async () => {
    mocks.openai.mockRejectedValue(new Error("fetch failed"))
    mocks.gemini.mockResolvedValueOnce({ image: Buffer.from("gemini"), provider: "gemini", model: "gemini-2.5-flash-image", estimatedCostUsd: 0, demo: false })
    const result = await editOpenAIWithGeminiFallback({ image: Buffer.from("photo"), width: 100, height: 100, prompt: "edit" })
    expect(mocks.openai).toHaveBeenCalledTimes(2)
    expect(result.provider).toBe("gemini")
  })

  it("retries OpenAI once after a timeout and does not touch Gemini when the retry works", async () => {
    mocks.openai.mockRejectedValueOnce(Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" }))
    mocks.openai.mockResolvedValueOnce({ image: Buffer.from("openai"), provider: "openai", model: "gpt-image", estimatedCostUsd: 0, demo: false })
    const result = await editOpenAIWithGeminiFallback({ image: Buffer.from("photo"), width: 100, height: 100, prompt: "edit" })
    expect(mocks.openai).toHaveBeenCalledTimes(2)
    expect(mocks.gemini).not.toHaveBeenCalled()
    expect(result.provider).toBe("openai")
  })

  it("retries a 5xx once, then falls back to Gemini", async () => {
    mocks.openai.mockRejectedValue(new Error("OpenAI edit failed (502)"))
    mocks.gemini.mockResolvedValueOnce({ image: Buffer.from("gemini"), provider: "gemini", model: "gemini-2.5-flash-image", estimatedCostUsd: 0, demo: false })
    const result = await editOpenAIWithGeminiFallback({ image: Buffer.from("photo"), width: 100, height: 100, prompt: "edit" })
    expect(mocks.openai).toHaveBeenCalledTimes(2)
    expect(result.provider).toBe("gemini")
  })

  it("does not retry OpenAI when the account is out of credits (log 2026-10-04 08:52 UTC)", async () => {
    mocks.openai.mockRejectedValue(new Error("You have no credits remaining. Add credits to continue using the API [insufficient_quota]"))
    mocks.gemini.mockResolvedValueOnce({ image: Buffer.from("gemini"), provider: "gemini", model: "gemini-2.5-flash-image", estimatedCostUsd: 0, demo: false })
    await editOpenAIWithGeminiFallback({ image: Buffer.from("photo"), width: 100, height: 100, prompt: "edit" })
    expect(mocks.openai).toHaveBeenCalledTimes(1)
    expect(mocks.gemini).toHaveBeenCalledTimes(1)
  })

  it("uses GOOGLE_API_KEY when GEMINI_API_KEY is absent", async () => {
    delete process.env.GEMINI_API_KEY
    process.env.GOOGLE_API_KEY = "google-test-key"
    mocks.openai.mockRejectedValueOnce(new Error("insufficient_quota"))
    mocks.gemini.mockResolvedValueOnce({ image: Buffer.from("gemini"), provider: "gemini", model: "gemini-2.5-flash-image", estimatedCostUsd: 0, demo: false })
    const result = await editOpenAIWithGeminiFallback({ image: Buffer.from("photo"), width: 100, height: 100, prompt: "edit" })
    expect(mocks.gemini).toHaveBeenCalledTimes(1)
    expect(result.provider).toBe("gemini")
  })

})
