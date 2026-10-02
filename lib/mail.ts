export const RESEND_SANDBOX_FROM = "My Custom Ride <onboarding@resend.dev>"

type Env = Record<string, string | undefined>

export function resendSandboxEnabled(env: Env = process.env) {
  const flag = (env.RESEND_SANDBOX ?? "").trim().toLowerCase()
  return flag === "1" || flag === "true" || flag === "yes"
}

/** Unset EMAIL_FROM, or RESEND_SANDBOX, uses the Resend test sender. A custom from is kept until Resend says that domain is unverified. */
export function resendFromAddress(env: Env = process.env) {
  if (resendSandboxEnabled(env)) return RESEND_SANDBOX_FROM
  const configured = (env.EMAIL_FROM ?? "").trim()
  return configured || RESEND_SANDBOX_FROM
}

export function resendSenderDomain(from: string) {
  const match = from.match(/<([^>]+)>/)
  const address = (match?.[1] ?? from).trim()
  const at = address.lastIndexOf("@")
  return at >= 0 ? address.slice(at + 1).toLowerCase() : ""
}

export function shouldRetryUnverifiedDomain(from: string, message: string) {
  if (resendSenderDomain(from) === "resend.dev") return false
  return /domain is not verified/i.test(message)
}

type DomainCache = { domain: string; at: number; verified: boolean }
let domainCache: DomainCache | null = null

export function clearResendDomainCache() {
  domainCache = null
}

/** True when this sender domain is verified in the Resend account. Sandbox and lookup failures are not verified. */
export async function resendDomainVerified(key: string, domain: string) {
  const name = domain.trim().toLowerCase()
  if (!key || !name || name === "resend.dev") return false
  const now = Date.now()
  if (domainCache && domainCache.domain === name && now - domainCache.at < 5 * 60 * 1000) return domainCache.verified
  try {
    const response = await fetch("https://api.resend.com/domains", {
      headers: { Authorization: `Bearer ${key}` },
    })
    if (!response.ok) {
      domainCache = { domain: name, at: now, verified: false }
      return false
    }
    const body = (await response.json()) as { data?: { name?: string; status?: string }[] }
    const verified = (body.data ?? []).some((row) => row.name?.toLowerCase() === name && row.status === "verified")
    domainCache = { domain: name, at: now, verified }
    return verified
  } catch {
    return false
  }
}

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

async function postResend(key: string, from: string, input: { to: string; subject: string; text: string }) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: input.to,
      subject: input.subject,
      text: input.text,
    }),
  })
  if (response.ok) return { ok: true as const }
  const detail = resendErrorDetail(response.status, await response.text())
  console.error(JSON.stringify({ event: "resend_failed", status: detail.status, message: detail.message }))
  return { ok: false as const, status: detail.status, message: detail.message }
}

export async function sendResend(input: { to: string; subject: string; text: string }) {
  const key = process.env.RESEND_API_KEY
  if (!key) return "skipped" as const
  const from = resendFromAddress()
  const first = await postResend(key, from, input)
  if (first.ok) return "email" as const
  if (shouldRetryUnverifiedDomain(from, first.message)) {
    console.error(JSON.stringify({ event: "resend_sandbox_retry", status: first.status, message: first.message }))
    const second = await postResend(key, RESEND_SANDBOX_FROM, input)
    if (second.ok) return "email" as const
  }
  return "failed" as const
}
