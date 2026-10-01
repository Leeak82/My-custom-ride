/** Public origin from APP_URL. Production is https://mycustomride.app. */
export function appUrl() {
  return (process.env.APP_URL || "http://127.0.0.1:43123").replace(/\/$/, "")
}

export function sessionSecret() {
  return new TextEncoder().encode(
    process.env.SESSION_SECRET || "dev-only-car-modz-secret-change-me",
  )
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
