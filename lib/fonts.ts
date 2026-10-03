import localFont from "next/font/local"

/** Display face for the wordmark and headings. Preloaded so screens do not fall back to Impact. */
export const headingFont = localFont({
  src: "../public/fonts/anton-latin.woff2",
  variable: "--font-anton",
  display: "swap",
  weight: "400",
  adjustFontFallback: false,
})

/** Body face. Self-hosted so copy does not depend on a system font that changes per device. */
export const bodyFont = localFont({
  src: [
    { path: "../public/fonts/dm-sans-latin-400.woff2", weight: "400", style: "normal" },
    { path: "../public/fonts/dm-sans-latin-500.woff2", weight: "500", style: "normal" },
    { path: "../public/fonts/dm-sans-latin-700.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-dm",
  display: "swap",
  adjustFontFallback: false,
})
