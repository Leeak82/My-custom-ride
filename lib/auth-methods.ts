import { readEnv } from "@/lib/ai/providers"

export type AuthMethods = {
  email: boolean
  google: boolean
  comingSoon: boolean
}

export function authMethods(input: {
  resend: string
  googleId: string
  googleSecret: string
  production: boolean
}): AuthMethods {
  const email = Boolean(input.resend) || !input.production
  const google = Boolean(input.googleId && input.googleSecret)
  return { email, google, comingSoon: !email && !google }
}

export function authMethodsFromEnv(): AuthMethods {
  return authMethods({
    resend: readEnv("RESEND_API_KEY"),
    googleId: readEnv("GOOGLE_CLIENT_ID"),
    googleSecret: readEnv("GOOGLE_CLIENT_SECRET"),
    production: process.env.NODE_ENV === "production",
  })
}

export const EMAIL_SIGNIN_LATER = "Sign-in by email is coming soon."
