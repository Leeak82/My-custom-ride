export const FREE_RENDERS = 3

export const PACKS = [
  {
    id: "pack_25",
    credits: 25,
    amountCents: 499,
    name: "25 renders",
    detail: "20¢ a render",
  },
  {
    id: "pack_80",
    credits: 80,
    amountCents: 1299,
    name: "80 renders",
    detail: "16¢ a render",
  },
] as const

export type Pack = (typeof PACKS)[number]

export function getPack(id: string) {
  return PACKS.find((pack) => pack.id === id) ?? null
}

export function appUrl() {
  return (process.env.APP_URL || "http://127.0.0.1:43123").replace(/\/$/, "")
}

export function sessionSecret() {
  return new TextEncoder().encode(
    process.env.SESSION_SECRET || "dev-only-stillframe-secret-change-me",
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
  return fromEnv || `STILLFRAME_${retailer.toUpperCase()}_PLACEHOLDER`
}
