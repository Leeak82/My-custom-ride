const KEY_QUERY = /[?&](?:api[_-]?key|key|token|secret|password|access_token)=/i
const GOOGLE_KEY = /AIza[0-9A-Za-z\-_]{10,}/g
const KEY_ASSIGN = /(api[_-]?key|x-goog-api-key|token|secret|password)(\s*[=:]\s*)([^\s&"']+)/gi

function redactUrl(url: string) {
  if (KEY_QUERY.test(url) || /AIza[0-9A-Za-z\-_]{10,}/.test(url)) return "[redacted-url]"
  return url
}

export function sanitizeText(value: string) {
  return value
    .replace(/https?:\/\/[^\s"'<>]+/gi, (url) => redactUrl(url))
    .replace(GOOGLE_KEY, "<redacted>")
    .replace(KEY_ASSIGN, "$1$2<redacted>")
}

export function sanitizeError(error: unknown) {
  const parts: string[] = []
  if (error instanceof Error) {
    parts.push(error.message)
    const cause = error.cause
    if (cause instanceof Error) parts.push(cause.message)
    else if (cause && typeof cause === "object" && "code" in cause) parts.push(String((cause as { code?: unknown }).code || ""))
  } else if (typeof error === "string") {
    parts.push(error)
  } else {
    return "failed"
  }
  const text = sanitizeText(parts.filter(Boolean).join(" ")).replace(/\s+/g, " ").trim()
  return (text || "failed").slice(0, 180)
}
