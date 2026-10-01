import { readFile } from "node:fs/promises"
import path from "node:path"
import { NextResponse } from "next/server"
import { editWithOpenAI } from "@/lib/ai/openai"
import { readEnv } from "@/lib/ai/providers"
import { normalizePhoto } from "@/lib/images"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const PROMPT = [
  "Edit this photograph in place.",
  "Preserve the exact Yamaha MT-07: the same blue, white, and red graphics, camera angle, lens, outdoor background, lighting, road, sky, and shadows.",
  "Do not add a rider, fairing, windshield, or window tint. This is a naked motorcycle with no cabin glass. Do not invent glass or darken the paint.",
  "Change only these two things:",
  "Replace both the front wheel and the rear wheel with gloss black multi-spoke cast wheels of the same diameter. Keep the tires, brake discs, and sprocket. The spokes and rims should read as black metal in the same sunlight.",
  "Lower the suspension slightly so the motorcycle sits closer to the pavement. The wheels stay planted on the same spots on the ground. The frame, engine, tank, and seat move down together by a small believable amount. Do not stretch the bike or change its proportions.",
  "Every other pixel should stay as close to the original as possible. The result must look like a photograph, not an illustration.",
].join(" ")

type Job = {
  status: "running" | "done" | "error"
  image?: Buffer
  error?: string
}

const state = globalThis as typeof globalThis & { __heroSample?: Job }

function authorized(request: Request) {
  const token = readEnv("HERO_SAMPLE_TOKEN")
  if (token.length < 16) return false
  const header = request.headers.get("authorization") || ""
  return header === `Bearer ${token}`
}

export async function POST(request: Request) {
  if (!authorized(request)) return new NextResponse(null, { status: 404 })
  const current = state.__heroSample
  if (current?.status === "running" || current?.status === "done") {
    return NextResponse.json({ status: current.status })
  }
  state.__heroSample = { status: "running" }
  void run().catch((error: unknown) => {
    state.__heroSample = { status: "error", error: String(error).slice(0, 400) }
  })
  return NextResponse.json({ status: "running" })
}

export async function GET(request: Request) {
  if (!authorized(request)) return new NextResponse(null, { status: 404 })
  const job = state.__heroSample
  if (!job) return NextResponse.json({ status: "idle" })
  if (job.status === "done" && job.image) {
    return new NextResponse(new Uint8Array(job.image), {
      headers: {
        "content-type": "image/jpeg",
        "cache-control": "no-store",
      },
    })
  }
  if (job.status === "error") {
    return NextResponse.json({ status: "error", error: job.error }, { status: 500 })
  }
  return NextResponse.json({ status: job.status })
}

async function run() {
  const file = await readFile(path.join(process.cwd(), "public/samples/motorcycle-mt07.jpg"))
  const photo = await normalizePhoto(file, 1400)
  const previous = process.env.IMAGE_QUALITY
  process.env.IMAGE_QUALITY = "medium"
  try {
    const edited = await editWithOpenAI({
      image: photo.jpeg,
      width: photo.width,
      height: photo.height,
      prompt: PROMPT,
    })
    state.__heroSample = { status: "done", image: Buffer.from(edited.image) }
  } finally {
    if (previous === undefined) delete process.env.IMAGE_QUALITY
    else process.env.IMAGE_QUALITY = previous
  }
}
