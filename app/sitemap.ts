import type { MetadataRoute } from "next"

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.APP_URL || "http://127.0.0.1:43123"
  return ["", "/wheels", "/wraps", "/tint", "/stance", "/interior", "/pricing", "/shops", "/privacy", "/terms"].map(
    (path) => ({ url: `${base}${path || "/"}`, changeFrequency: "weekly" as const, priority: path === "" ? 1 : 0.7 }),
  )
}
