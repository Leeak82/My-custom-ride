import { NextResponse } from "next/server"
import { editWithOpenAI } from "@/lib/ai/openai"
import { readEnv } from "@/lib/ai/providers"
import { normalizePhoto } from "@/lib/images"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const PROMPT = [
  "Edit this photograph in place.",
  "Preserve the exact silver Ford Escape: the same side profile, camera angle, lens, trees, road, sky, lighting, shadows, and license plate.",
  "Do not invent a different vehicle, do not flip the view, and do not restyle the photo.",
  "Change only these three things:",
  "Replace both wheels with gloss black multi-spoke wheels of the same diameter. Keep the tires planted in the same spots. The spokes and rims should read as black metal in the same sunlight.",
  "Lower the body slightly so the Escape sits closer to the pavement. The wheels stay planted. Doors, fenders, glass, and roof move down together by a small believable amount, and the gap between each tire and its arch shrinks. Do not stretch the car or change its proportions.",
  "Tint only the side windows and the rear glass to a medium-dark smoke. Leave the windshield clear. Do not darken the silver paint, the wheels, or the sky.",
  "Every other pixel should stay as close to the original as possible. The result must look like a photograph, not an illustration.",
].join(" ")

type Job = {
  status: "running" | "done" | "error"
  images?: Buffer[]
  error?: string
}

const state = globalThis as typeof globalThis & { __carSample?: Job }

function authorized(request: Request) {
  const token = readEnv("CAR_SAMPLE_TOKEN")
  if (token.length < 16) return false
  const header = request.headers.get("authorization") || ""
  return header === `Bearer ${token}`
}

export async function POST(request: Request) {
  if (!authorized(request)) return new NextResponse(null, { status: 404 })
  const current = state.__carSample
  if (current?.status === "running" || current?.status === "done") {
    return NextResponse.json({ status: current.status, count: current.images?.length ?? 0 })
  }
  const bytes = Buffer.from(await request.arrayBuffer())
  if (bytes.length < 1000 || bytes.length > 8_000_000) {
    return NextResponse.json({ status: "error", error: "bad image" }, { status: 400 })
  }
  state.__carSample = { status: "running" }
  void run(bytes).catch((error: unknown) => {
    state.__carSample = { status: "error", error: String(error).slice(0, 400) }
  })
  return NextResponse.json({ status: "running" })
}

export async function GET(request: Request) {
  if (!authorized(request)) return new NextResponse(null, { status: 404 })
  const job = state.__carSample
  if (!job) return NextResponse.json({ status: "idle" })
  const index = Number(new URL(request.url).searchParams.get("i") || "0")
  if (job.status === "done" && job.images?.[index]) {
    return new NextResponse(new Uint8Array(job.images[index]), {
      headers: { "content-type": "image/jpeg", "cache-control": "no-store" },
    })
  }
  if (job.status === "error") return NextResponse.json({ status: "error", error: job.error }, { status: 500 })
  return NextResponse.json({ status: job.status, count: job.images?.length ?? 0 })
}

async function run(bytes: Buffer) {
  const photo = await normalizePhoto(bytes, 1400)
  const previous = process.env.IMAGE_QUALITY
  process.env.IMAGE_QUALITY = "medium"
  try {
    const edited = await Promise.all(
      [0, 1].map(() =>
        editWithOpenAI({
          image: photo.jpeg,
          width: photo.width,
          height: photo.height,
          prompt: PROMPT,
        }),
      ),
    )
    state.__carSample = { status: "done", images: edited.map((item) => Buffer.from(item.image)) }
  } finally {
    if (previous === undefined) delete process.env.IMAGE_QUALITY
    else process.env.IMAGE_QUALITY = previous
  }
}
