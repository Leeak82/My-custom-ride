import { readEnv } from "@/lib/ai/providers"
import { resendDomainVerified, resendFromAddress, resendSenderDomain } from "@/lib/mail"

export type AuthMethods = {
  email: boolean
  google: boolean
  comingSoon: boolean
}

type Env = Record<string, string | undefined>

export function emailLoginFlag(value: string | undefined): boolean | null {
  const flag = (value ?? "").trim().toLowerCase()
  if (flag === "1" || flag === "true" || flag === "yes") return true
  if (flag === "0" || flag === "false" || flag === "no") return false
  return null
}

/**
 * Sandbox mail stays hidden. A verified EMAIL_FROM domain turns email sign-in back on.
 * EMAIL_LOGIN_ENABLED forces it on or off.
 */
export function emailLoginDecision(env: Env, production: boolean): "on" | "off" | "check" {
  const flag = emailLoginFlag(env.EMAIL_LOGIN_ENABLED)
  if (flag === true) return "on"
  if (flag === false) return "off"
  if (!production) return "on"
  const domain = resendSenderDomain(resendFromAddress(env))
  if (!domain || domain === "resend.dev") return "off"
  return "check"
}

export async function resolveEmailLogin(env: Env, production: boolean) {
  const decision = emailLoginDecision(env, production)
  if (decision === "on") return true
  if (decision === "off") return false
  const domain = resendSenderDomain(resendFromAddress(env))
  return resendDomainVerified((env.RESEND_API_KEY ?? "").trim(), domain)
}

export function authMethods(input: {
  resend: string
  googleId: string
  googleSecret: string
  production: boolean
  /** When omitted, production hides email and development keeps the dev inbox. */
  emailLogin?: boolean
}): AuthMethods {
  const emailLogin = input.emailLogin ?? !input.production
  const email = (Boolean(input.resend) || !input.production) && emailLogin
  const google = Boolean(input.googleId && input.googleSecret)
  return { email, google, comingSoon: !email && !google }
}

export async function authMethodsFromEnv(): Promise<AuthMethods> {
  const production = process.env.NODE_ENV === "production"
  const emailLogin = await resolveEmailLogin(process.env, production)
  return authMethods({
    resend: readEnv("RESEND_API_KEY"),
    googleId: readEnv("GOOGLE_CLIENT_ID"),
    googleSecret: readEnv("GOOGLE_CLIENT_SECRET"),
    production,
    emailLogin,
  })
}

export const EMAIL_SIGNIN_LATER = "Sign-in by email is coming soon."
