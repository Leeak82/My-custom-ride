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
          alignItems: "flex-end",
          justifyContent: "flex-start",
          background: "#0c0d0f",
          color: "#f4f7f8",
          fontSize: 64,
          fontWeight: 700,
          letterSpacing: -2,
          padding: 18,
          textShadow: "4px 4px 0 #C6FF00, 8px 8px 0 #22E6FF",
        }}
      >
        CM
      </div>
    ),
    { ...size },
  )
}
