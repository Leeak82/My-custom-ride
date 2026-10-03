/** Vitest stand-in for next/font/local. The real module is an empty file that Next's compiler replaces. */
export default function localFont(options?: { variable?: string }) {
  return {
    className: "font-stub",
    variable: options?.variable ?? "--font-stub",
    style: { fontFamily: "Anton, sans-serif" },
  }
}
