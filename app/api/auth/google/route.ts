import { NextResponse } from "next/server"
import { appUrl, cookieBase } from "@/lib/config"

export const runtime = "nodejs"

export async function GET() {
  const id = process.env.GOOGLE_CLIENT_ID
  const secret = process.env.GOOGLE_CLIENT_SECRET
  if (!id || !secret) {
    return NextResponse.redirect(`${appUrl()}/account?error=google`)
  }
  const state = crypto.randomUUID()
  const params = new URLSearchParams({
    client_id: id,
    redirect_uri: `${appUrl()}/api/auth/google/callback`,
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  })
  const response = NextResponse.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`)
  response.cookies.set("sf_oauth_state", state, { ...cookieBase(), maxAge: 600 })
  return response
}
