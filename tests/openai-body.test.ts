import { describe, expect, it } from "vitest"
import { readOpenAIEditBody } from "@/lib/ai/openai-body"

describe("openai edit body", () => {
  it("decodes the image from streamed JSON and keeps usage", async () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9, 1, 2, 3, 4, 5, 6, 7, 8])
    const json = JSON.stringify({
      data: [{ b64_json: jpeg.toString("base64") }],
      usage: { input_tokens: 10, output_tokens: 20, input_tokens_details: { text_tokens: 4, image_tokens: 6 } },
    })
    const bytes = new TextEncoder().encode(json)
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7))
        controller.close()
      },
    })
    const parsed = await readOpenAIEditBody(body)
    expect(parsed.image?.equals(jpeg)).toBe(true)
    expect(parsed.usage?.output_tokens).toBe(20)
    expect(parsed.usage?.input_tokens_details?.image_tokens).toBe(6)
  })

  it("reads an error payload that has no image", async () => {
    const json = JSON.stringify({ error: { message: "billing", code: "insufficient_quota" } })
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(json))
        controller.close()
      },
    })
    const parsed = await readOpenAIEditBody(body)
    expect(parsed.image).toBeNull()
    expect(parsed.error?.code).toBe("insufficient_quota")
  })
})
