import { getActor } from "@/lib/actor"
import { topicForAssistant, trackRequest } from "@/lib/analytics"
import { runAssistant, type ChatMessage } from "@/lib/assistant/run"
import type { VehicleQuery } from "@/lib/catalog"

export const runtime = "nodejs"
export const maxDuration = 60

export async function POST(request: Request) {
  const actor = await getActor()
  const body = (await request.json()) as {
    messages?: ChatMessage[]
    vehicle?: VehicleQuery | null
    zip?: string | null
  }
  const messages = Array.isArray(body.messages) ? body.messages.slice(-8) : []
  await trackRequest(request, "assistant_used", { topic: topicForAssistant(messages) }, actor.deviceId)
  const encoder = new TextEncoder()
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: unknown) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
      try {
        for await (const event of runAssistant({ messages, vehicle: body.vehicle, zip: body.zip })) send(event)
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
