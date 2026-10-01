import { ImageResponse } from "next/og"

export const size = { width: 32, height: 32 }
export const contentType = "image/png"

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: 32,
          height: 32,
          display: "flex",
          flexDirection: "column",
          background: "#0c0d0f",
          borderRadius: 7,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            display: "flex",
            flex: 1,
            alignItems: "flex-end",
            justifyContent: "center",
            fontSize: 11,
            fontWeight: 800,
            letterSpacing: -0.6,
            lineHeight: 1,
            paddingBottom: 2,
          }}
        >
          <span style={{ color: "#e8eef3" }}>MC</span>
          <span style={{ color: "#C6FF00" }}>R</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 2, padding: "0 3px 3px" }}>
          <div style={{ width: 18, height: 2, background: "#C6FF00", marginLeft: 1 }} />
          <div style={{ width: 18, height: 2, background: "#FF2BD6", marginLeft: 8 }} />
        </div>
      </div>
    ),
    { ...size },
  )
}
