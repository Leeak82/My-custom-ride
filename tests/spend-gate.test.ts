import { describe, expect, it, vi } from "vitest"
import { googleSignInHref, safeNextPath } from "@/lib/return-path"
import { parseStudioDraft, serializeStudioDraft } from "@/lib/studio-draft"

vi.mock("@/lib/actor", () => ({
  getActor: async () => ({
    deviceId: "11111111-1111-4111-8111-111111111111",
    user: null,
    needsDeviceCookie: false,
  }),
  clientIp: () => "127.0.0.1",
}))

vi.mock("@/lib/assistant/run", () => ({
  runAssistant: async function* () {
    yield { type: "meta", source: "local", model: null }
    yield { type: "text", delta: "guest assistant" }
  },
}))

describe("return path", () => {
  it("only sends a signed-in rider back to the studio, garage, or pricing", () => {
    expect(safeNextPath("/studio")).toBe("/studio")
    expect(safeNextPath("https://evil.example/studio")).toBe("/dashboard")
    expect(safeNextPath("//evil.example")).toBe("/dashboard")
    expect(safeNextPath("/api/render")).toBe("/dashboard")
    expect(safeNextPath(undefined)).toBe("/dashboard")
    expect(googleSignInHref("/studio")).toBe("/api/auth/google?next=%2Fstudio")
    expect(googleSignInHref(null)).toBe("/api/auth/google")
  })
})

describe("studio draft", () => {
  it("keeps the photo, vehicle, and mods for the step they were on", () => {
    const raw = serializeStudioDraft({
      step: 4,
      kind: "exterior",
      upload: { id: "upl", url: "/api/uploads/upl", kind: "exterior", width: 800, height: 600 },
      vehicle: { year: 2014, make: "Ford", model: "Escape", trim: "EcoBoost", class: "car" },
      vehicleConfirmed: true,
      fields: { year: "2014", make: "Ford", model: "Escape", trim: "EcoBoost" },
      mods: [{ productId: "rays-ce28n", options: { finish: "Black", size: "18x8.5" } }],
      carLabel: "2014 Ford Escape",
    })
    const saved = parseStudioDraft(raw)
    expect(saved?.step).toBe(4)
    expect(saved?.upload.id).toBe("upl")
    expect(saved?.vehicle?.model).toBe("Escape")
    expect(saved?.mods.map((mod) => mod.productId)).toEqual(["rays-ce28n"])
    expect(saved?.vehicleConfirmed).toBe(true)
    expect(parseStudioDraft("{")).toBeNull()
    expect(parseStudioDraft(JSON.stringify({ step: 4, upload: { id: "x", url: "/x", kind: "exterior" }, mods: [] }))?.step).toBe(1)
  })
})

describe("signed-out spend", () => {
  it("lets a guest check a photo and ask the assistant, and still requires a real render body", async () => {
    const { POST: render } = await import("@/app/api/render/route")
    const { POST: detect } = await import("@/app/api/detect/route")
    const { POST: assistant } = await import("@/app/api/assistant/route")
    const renderResponse = await render(new Request("http://localhost/api/render", { method: "POST", body: "{}" }))
    const detectResponse = await detect(
      new Request("http://localhost/api/detect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uploadId: "missing" }),
      }),
    )
    const assistantResponse = await assistant(
      new Request("http://localhost/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content: "black wheels" }] }),
      }),
    )
    expect(renderResponse.status).toBe(400)
    expect((await renderResponse.json()).error.code).toBe("bad_request")
    expect(detectResponse.status).toBe(404)
    expect((await detectResponse.json()).error.code).toBe("missing_upload")
    expect(detectResponse.headers.get("set-cookie") || "").toContain("sf_guest")
    expect(assistantResponse.status).toBe(200)
    expect(assistantResponse.headers.get("content-type")).toContain("text/event-stream")
    expect(await assistantResponse.text()).toContain("guest assistant")
  })
})
