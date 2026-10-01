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
          background: "#171512",
          color: "#f4efe6",
          padding: 72,
        }}
      >
        <div style={{ fontSize: 36, letterSpacing: 1 }}>CAR-MODz</div>
        <div style={{ fontSize: 76, lineHeight: 0.95, maxWidth: 900 }}>
          See real parts on your car.
        </div>
        <div style={{ fontSize: 28 }}>Three free renders. No card.</div>
      </div>
    ),
    size,
  )
}
