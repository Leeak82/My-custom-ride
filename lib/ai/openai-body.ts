export type OpenAIUsage = {
  input_tokens?: number
  output_tokens?: number
  input_tokens_details?: { text_tokens?: number; image_tokens?: number; cached_tokens?: number }
  output_tokens_details?: { text_tokens?: number; image_tokens?: number }
}

export type OpenAIEditBody = {
  image: Buffer | null
  usage?: OpenAIUsage
  error?: { message?: string; code?: string; type?: string }
}

/**
 * Pull the edited image out of an images/edits response without keeping the
 * base64 text. The decoded JPEG is the only large allocation.
 */
export async function readOpenAIEditBody(body: ReadableStream<Uint8Array> | null): Promise<OpenAIEditBody> {
  if (!body) return { image: null }
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let prefix = ""
  let tail = ""
  let carry = ""
  const parts: Buffer[] = []
  let mode: "seek" | "read" | "tail" = "seek"
  const key = '"b64_json"'

  while (true) {
    const step = await reader.read()
    if (step.done) break
    let text = carry + decoder.decode(step.value, { stream: true })
    carry = ""
    if (mode === "seek") {
      prefix += text
      const at = prefix.indexOf(key)
      if (at < 0) continue
      const colon = prefix.indexOf(":", at + key.length)
      const quote = colon < 0 ? -1 : prefix.indexOf('"', colon + 1)
      if (quote < 0) continue
      text = prefix.slice(quote + 1)
      prefix = prefix.slice(0, at)
      mode = "read"
    }
    if (mode === "read") {
      const end = text.indexOf('"')
      if (end < 0) {
        const keep = text.length % 4
        const take = text.slice(0, text.length - keep)
        if (take) parts.push(Buffer.from(take, "base64"))
        carry = text.slice(text.length - keep)
        continue
      }
      const take = text.slice(0, end)
      if (take) parts.push(Buffer.from(take, "base64"))
      tail = text.slice(end + 1)
      mode = "tail"
      continue
    }
    tail += text
    if (tail.length > 16_384) tail = tail.slice(-16_384)
  }
  if (mode === "read" && carry) parts.push(Buffer.from(carry, "base64"))
  const around = `${prefix}\n${tail}`
  return {
    image: parts.length ? Buffer.concat(parts) : null,
    usage: extractUsage(around),
    error: extractError(around),
  }
}

function extractUsage(text: string): OpenAIUsage | undefined {
  const at = text.indexOf('"usage"')
  if (at < 0) return undefined
  const parsed = parseObject(text, text.indexOf("{", at))
  return parsed && typeof parsed === "object" ? (parsed as OpenAIUsage) : undefined
}

function extractError(text: string): OpenAIEditBody["error"] | undefined {
  const at = text.indexOf('"error"')
  if (at < 0) return undefined
  const parsed = parseObject(text, text.indexOf("{", at))
  if (!parsed || typeof parsed !== "object") return undefined
  const row = parsed as { message?: unknown; code?: unknown; type?: unknown }
  return {
    message: typeof row.message === "string" ? row.message : undefined,
    code: typeof row.code === "string" ? row.code : undefined,
    type: typeof row.type === "string" ? row.type : undefined,
  }
}

function parseObject(text: string, start: number) {
  if (start < 0) return null
  let depth = 0
  for (let i = start; i < text.length; i++) {
    if (text[i] === "{") depth += 1
    else if (text[i] === "}") {
      depth -= 1
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(start, i + 1)) as unknown
        } catch {
          return null
        }
      }
    }
  }
  return null
}
