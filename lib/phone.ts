import { hashToken } from "@/lib/session"

/** US 10-digit numbers become +1. Other numbers need a leading +. */
export function normalizePhone(input: string) {
  const trimmed = input.trim()
  const digits = trimmed.replace(/\D/g, "")
  if (digits.length === 10) return `+1${digits}`
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`
  if (trimmed.startsWith("+") && digits.length >= 10 && digits.length <= 15) return `+${digits}`
  return null
}

export function maskPhone(phone: string) {
  const tail = phone.slice(-4)
  return `••• ${tail}`
}

export function twilioConfigured() {
  return Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.VERIFY_SERVICE_SID)
}

export function devPhoneCodesAllowed() {
  if (twilioConfigured()) return false
  if (process.env.NODE_ENV === "production" && process.env.DEMO_PHONE_CODES !== "1") return false
  return true
}

export function hashPhoneCode(code: string) {
  return hashToken(code)
}

export async function sendTwilioVerification(phone: string) {
  const body = new URLSearchParams({ To: phone, Channel: "sms" })
  const response = await fetch(verifyUrl("Verifications"), {
    method: "POST",
    headers: twilioHeaders(),
    body,
  })
  if (!response.ok) {
    const text = await response.text()
    throw new Error(`Twilio Verify returned ${response.status}: ${text.slice(0, 180)}`)
  }
}

export async function checkTwilioVerification(phone: string, code: string) {
  const body = new URLSearchParams({ To: phone, Code: code })
  const response = await fetch(verifyUrl("VerificationCheck"), {
    method: "POST",
    headers: twilioHeaders(),
    body,
  })
  if (!response.ok) return false
  const payload = (await response.json()) as { status?: string }
  return payload.status === "approved"
}

function verifyUrl(action: "Verifications" | "VerificationCheck") {
  const sid = process.env.VERIFY_SERVICE_SID
  return `https://verify.twilio.com/v2/Services/${sid}/${action}`
}

function twilioHeaders() {
  const token = Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64")
  return {
    Authorization: `Basic ${token}`,
    "Content-Type": "application/x-www-form-urlencoded",
  }
}
