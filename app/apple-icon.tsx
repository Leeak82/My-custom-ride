import { ImageResponse } from "next/og"

export const size = { width: 180, height: 180 }
export const contentType = "image/png"

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: 180,
          height: 180,
          display: "flex",
          flexDirection: "column",
          background: "#0c0d0f",
          padding: 22,
        }}
      >
        <div
          style={{
            display: "flex",
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            fontSize: 72,
            fontWeight: 800,
            letterSpacing: -3,
            lineHeight: 1,
          }}
        >
          <span style={{ color: "#e8eef3" }}>MC</span>
          <span style={{ color: "#C6FF00" }}>R</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ width: 108, height: 10, background: "#C6FF00" }} />
          <div style={{ width: 108, height: 10, background: "#FF2BD6", marginLeft: 28 }} />
        </div>
      </div>
    ),
    { ...size },
  )
}
