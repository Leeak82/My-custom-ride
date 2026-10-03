import { ImageResponse } from "next/og"
import { BRAND_LOCKUP, BRAND_NAME } from "@/lib/brand"
import { FREE_THEN_SIGN_IN } from "@/lib/guest-copy"

export const alt = `${BRAND_NAME} — real parts on your car`
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#0c0d0f",
          color: "#f4f7f8",
          padding: 72,
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-end" }}>
          <div style={{ display: "flex", fontSize: 132, fontWeight: 800, letterSpacing: -4, lineHeight: 0.8 }}>
            <span style={{ color: "#e8eef3" }}>MC</span>
            <span style={{ color: "#C6FF00" }}>R</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", marginLeft: 36, marginBottom: 8 }}>
            <div style={{ width: 520, height: 12, background: "#FF2BD6" }} />
            <div style={{ display: "flex", fontSize: 42, letterSpacing: 6, marginTop: 16, marginBottom: 16 }}>
              {BRAND_LOCKUP}
            </div>
            <div style={{ width: 520, height: 12, background: "#22E6FF" }} />
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 64, lineHeight: 0.95, maxWidth: 980 }}>
          Your car. Your build.
        </div>
        <div style={{ display: "flex", fontSize: 28, color: "#C6FF00" }}>{FREE_THEN_SIGN_IN}.</div>
      </div>
    ),
    size,
  )
}

