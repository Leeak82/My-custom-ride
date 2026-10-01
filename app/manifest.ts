import type { MetadataRoute } from "next"
import { BRAND_NAME, PWA_SHORT_NAME } from "@/lib/brand"

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BRAND_NAME,
    short_name: PWA_SHORT_NAME,
    description: "Real parts on a photo of your car.",
    start_url: "/studio",
    display: "standalone",
    background_color: "#0c0d0f",
    theme_color: "#0c0d0f",
    icons: [
      { src: "/icon", sizes: "32x32", type: "image/png" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  }
}
