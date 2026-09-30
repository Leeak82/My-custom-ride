import type { MetadataRoute } from "next"

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Stillframe",
    short_name: "Stillframe",
    description: "Real parts on a photo of your car.",
    start_url: "/studio",
    display: "standalone",
    background_color: "#171512",
    theme_color: "#171512",
  }
}
