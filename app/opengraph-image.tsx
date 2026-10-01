import { ImageResponse } from "next/og"

export const alt = "CAR-MODz — real parts on your car"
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
        <div
          style={{
            display: "flex",
            fontSize: 92,
            lineHeight: 0.85,
            letterSpacing: 2,
            color: "#f4f7f8",
            textShadow: "6px 6px 0 #C6FF00, 12px 12px 0 #22E6FF",
          }}
        >
          CAR-MODz
        </div>
        <div style={{ display: "flex", fontSize: 64, lineHeight: 0.95, maxWidth: 900 }}>
          See real parts on your car.
        </div>
        <div style={{ display: "flex", fontSize: 28, color: "#C6FF00" }}>Five renders after sign-in.</div>
      </div>
    ),
    size,
  )
}
