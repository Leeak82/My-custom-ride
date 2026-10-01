import { getActor } from "@/lib/actor"
import { topicForAssistant, trackRequest } from "@/lib/analytics"
import { runAssistant, type ChatMessage } from "@/lib/assistant/run"
import type { VehicleQuery } from "@/lib/catalog"
import { hitRateLimit } from "@/lib/rate-limit"
import { assistantRequestSchema } from "@/lib/render-request"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"
export const maxDuration = 60

export async function POST(request: Request) {
  const actor = await getActor()
  if (!actor.user) {
    return Response.json(
      { error: { code: "auth_required", message: "Sign in to get your 5 free renders." } },
      { status: 401 },
    )
  }
  if (await hitRateLimit(`assistant:${actor.deviceId}`, 20, 10 * 60)) {
    return Response.json(
      { error: { code: "rate_limited", message: "Too many assistant messages. Try again in a few minutes." } },
      { status: 429 },
    )
  }
  const parsed = assistantRequestSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return Response.json({ error: { code: "bad_request", message: "Send a short message." } }, { status: 400 })
  }
  const body = parsed.data
  const messages = (body.messages ?? []).slice(-8) as ChatMessage[]
  await trackRequest(request, "assistant_used", { topic: topicForAssistant(messages) }, actor.deviceId)
  const encoder = new TextEncoder()
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: unknown) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
      try {
        for await (const event of runAssistant({
          messages,
          vehicle: (body.vehicle ?? null) as VehicleQuery | null,
          zip: body.zip,
          kind: body.kind,
        })) send(event)
        send({ type: "done" })
      } catch (error) {
        send({ type: "error", message: error instanceof Error ? error.message : "The assistant failed." })
      } finally {
        controller.close()
      }
    },
  })
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
    },
  })
}
