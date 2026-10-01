export function resendErrorDetail(status: number, body: string) {
  const cleaned = body.replace(/re_[A-Za-z0-9_]+/g, "[redacted]").replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
  try {
    const parsed = JSON.parse(cleaned) as { message?: unknown; name?: unknown; statusCode?: unknown }
    const name = typeof parsed.name === "string" ? parsed.name : ""
    const message = typeof parsed.message === "string" ? parsed.message : ""
    const detail = [name, message].filter(Boolean).join(": ")
    return { status, message: (detail || `HTTP ${status}`).slice(0, 300) }
  } catch {
    const text = cleaned.replace(/\s+/g, " ").trim()
    return { status, message: (text || `HTTP ${status}`).slice(0, 300) }
  }
}

export async function sendResend(input: { to: string; subject: string; text: string }) {
  const key = process.env.RESEND_API_KEY
  if (!key) return "skipped" as const
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || "My Custom Ride <renders@mycustomride.app>",
      to: input.to,
      subject: input.subject,
      text: input.text,
    }),
  })
  if (!response.ok) {
    const detail = resendErrorDetail(response.status, await response.text())
    console.error(JSON.stringify({ event: "resend_failed", status: detail.status, message: detail.message }))
    return "failed" as const
  }
  return "email" as const
}
