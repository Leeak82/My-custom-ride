import { SignJWT, jwtVerify } from "jose"
import { createHash, randomBytes } from "crypto"
import { sessionSecret } from "@/lib/config"

export async function signUser(input: { uid: string; email: string }) {
  return new SignJWT(input)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(sessionSecret())
}

export async function readUserToken(token: string | undefined) {
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, sessionSecret())
    if (typeof payload.uid !== "string" || typeof payload.email !== "string") return null
    return { uid: payload.uid, email: payload.email }
  } catch {
    return null
  }
}

export function newMagicToken() {
  const token = randomBytes(32).toString("base64url")
  const tokenHash = createHash("sha256").update(token).digest("hex")
  return { token, tokenHash }
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex")
}
