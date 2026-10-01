import type { MetadataRoute } from "next"
import { appUrl } from "@/lib/config"

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/account", "/login", "/dashboard", "/studio", "/compare", "/shops/inbox", "/shops/inventory", "/api/"] },
    sitemap: `${appUrl()}/sitemap.xml`,
  }
}
