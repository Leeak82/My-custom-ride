/** Public origin from APP_URL. Production is https://mycustomride.app. */
export function appUrl() {
  return (process.env.APP_URL || "http://127.0.0.1:43123").replace(/\/$/, "")
}

export function sessionSecret() {
  const secret = process.env.SESSION_SECRET
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("Refusing to start: SESSION_SECRET is required in production.")
    }
    return new TextEncoder().encode("dev-only-car-modz-secret-change-me")
  }
  return new TextEncoder().encode(secret)
}

export function cookieBase() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
  }
}

export function affiliateId(retailer: "carid" | "tirerack" | "metro") {
  const fromEnv = {
    carid: process.env.AFFILIATE_CARID_ID,
    tirerack: process.env.AFFILIATE_TIRERACK_ID,
    metro: process.env.AFFILIATE_METRO_ID,
  }[retailer]
  return fromEnv || `CARMODZ_${retailer.toUpperCase()}_PLACEHOLDER`
}
