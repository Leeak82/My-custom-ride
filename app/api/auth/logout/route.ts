import { NextResponse } from "next/server"
import { cookieBase } from "@/lib/config"

export const runtime = "nodejs"

export async function POST() {
  const response = NextResponse.json({ ok: true })
  response.cookies.set("sf_user", "", { ...cookieBase(), maxAge: 0 })
  return response
}
