export function googleSignInHref(next?: string | null) {
  if (!next) return "/api/auth/google"
  return `/api/auth/google?next=${encodeURIComponent(next)}`
}

/** A same-site path the magic link or Google sign-in may return to. */
export function safeNextPath(raw: unknown) {
  if (typeof raw !== "string") return "/dashboard"
  const value = raw.trim()
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\") || value.includes("://")) return "/dashboard"
  if (value.startsWith("/api") || value.startsWith("/login")) return "/dashboard"
  const path = value.split("?")[0]?.split("#")[0] || ""
  if (path !== "/studio" && path !== "/dashboard" && path !== "/pricing" && path !== "/shops/inventory") return "/dashboard"
  return value.slice(0, 200)
}
