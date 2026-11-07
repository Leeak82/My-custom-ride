import type { MetadataRoute } from "next"
import { appUrl } from "@/lib/config"

export default function sitemap(): MetadataRoute.Sitemap {
  const base = appUrl()
  return ["", "/wheels", "/wraps", "/tint", "/stance", "/interior", "/pricing", "/shops", "/trending", "/privacy", "/terms"].map(
    (path) => ({ url: `${base}${path || "/"}`, changeFrequency: "weekly" as const, priority: path === "" ? 1 : 0.7 }),
  )
}
