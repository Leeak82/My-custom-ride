import { explainFitment, isInteriorBuildRequest, planInteriorBuild, searchCatalog, suggestShops, type Suggestion } from "@/lib/assistant/tools"
import { chatCostUsd } from "@/lib/ai/cost"
import { logCostEvent } from "@/lib/ai/cost-log"
import type { VehicleQuery } from "@/lib/catalog"
import { readEnv } from "@/lib/ai/providers"

export type ChatMessage = { role: "user" | "assistant"; content: string }

export type AssistantEvent =
  | { type: "text"; delta: string }
  | { type: "suggestions"; suggestions: Suggestion[] }
  | { type: "meta"; source: "openai" | "local"; model: string | null }

const TOOLS = [
  {
    type: "function",
    function: {
      name: "search_catalog",
      description: "Search the real My Custom Ride catalog. Only recommend products this returns.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" },
          category: { type: "string", description: "wheels, wrap, tint, stance, bodykit, lights, interior, upholstery, calipers, or underglow" },
          budgetUsd: { type: "number" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "check_fitment",
      description: "Look up bolt pattern and a Fits / Check / Won't fit badge for one catalog wheel.",
      parameters: {
        type: "object",
        properties: {
          productId: { type: "string" },
          size: { type: "string" },
        },
        required: ["productId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "plan_interior_build",
      description:
        "Assemble one listed steering wheel, shift knob, seat part, and lighting kit whose published price floors fit a budget. Use this for an interior build instead of returning only seat covers.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" },
          budgetUsd: { type: "number" },
        },
        required: ["query", "budgetUsd"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "find_shops",
      description: "List partner shops and, when configured, Google Places results. Never invent a shop.",
      parameters: {
        type: "object",
        properties: {
          kind: { type: "string", description: "wrap, tint, wheels, interior, upholstery, calipers, or underglow" },
        },
      },
    },
  },
]

export async function* runAssistant(input: {
  messages: ChatMessage[]
  vehicle?: VehicleQuery | null
  zip?: string | null
  kind?: "exterior" | "interior" | null
}): AsyncGenerator<AssistantEvent> {
  const history = input.messages.filter((message) => message.content.trim()).slice(-8)
  if (!readEnv("OPENAI_API_KEY")) {
    yield* localAssistant(history, input.vehicle, input.zip, input.kind)
    return
  }
  yield* openaiAssistant(history, input.vehicle, input.zip, input.kind)
}

async function* localAssistant(
  messages: ChatMessage[],
  vehicle?: VehicleQuery | null,
  zip?: string | null,
  kind?: "exterior" | "interior" | null,
): AsyncGenerator<AssistantEvent> {
  yield { type: "meta", source: "local", model: null }
  logCostEvent("assistant_cost", { source: "local", model: null, usd: 0, note: "local catalog, no provider call" })
  const last = messages.filter((message) => message.role === "user").at(-1)?.content ?? ""
  const budget = Number(last.match(/\$\s?([0-9,]+)/)?.[1]?.replace(/,/g, ""))
  const text = last.toLowerCase()
  if (kind !== "exterior" && isInteriorBuildRequest(last) && Number.isFinite(budget) && budget > 0) {
    const build = planInteriorBuild({ query: last, budgetUsd: budget, vehicle })
    const shops = await suggestShops({ zip, kind: "interior" })
    const lines = [
      "Local assistant. No OpenAI key is set, so this build is assembled from catalog prices, not a model.",
      build.note,
      shops.note,
      shops.shops.length ? `Shops: ${shops.shops.map((shop) => (shop.partner ? `${shop.name} (partner${shop.city ? `, ${shop.city}` : ""})` : shop.name)).join("; ")}.` : "No interior shop is listed.",
    ]
    yield { type: "suggestions", suggestions: build.lines }
    yield { type: "text", delta: lines.join(" ") }
    return
  }
  const suggestions = await searchCatalog({
    query: last,
    budgetUsd: Number.isFinite(budget) && budget > 0 ? budget : null,
    vehicle,
  })
  const shopKind = vehicle?.class === "motorcycle" || /\b(motorcycle|bike)\b/i.test(last)
    ? "motorcycle"
    : /subwoofer|sub box|enclosure|car audio|\baudio\b/.test(text)
      ? "audio"
      : /upholstery|alcantara|suedezkin|headliner|door card|reupholster|carpet|floor mat|floor liner/.test(text)
      ? "upholstery"
      : /caliper|brembo|wilwood|stoptech/.test(text)
        ? "calipers"
        : /underglow|under glow|accent lighting/.test(text)
          ? "underglow"
          : text.includes("tint")
        ? "tint"
        : text.includes("wrap")
          ? "wrap"
          : "wheels"
  const shops = await suggestShops({ zip, kind: shopKind })
  const missing: string[] = []
  if (!vehicle?.make || !vehicle.model) {
    missing.push(vehicle?.class === "motorcycle" ? "which motorcycle (year, make, and model)" : "which car (year, make, and model)")
  }
  if (!budget) missing.push("a budget")
  const lines = [
    "Local assistant. No OpenAI key is set, so this is a catalog search, not a model.",
    suggestions.length
      ? `Catalog matches: ${suggestions.map((item) => `${item.label} (${item.priceNote || "price not listed"})`).join("; ")}.`
      : "Nothing in the catalog matched that description for this vehicle.",
    shops.note,
    shops.shops.length ? `Shops: ${shops.shops.map((shop) => (shop.partner ? `${shop.name} (partner${shop.city ? `, ${shop.city}` : ""})` : shop.name)).join("; ")}.` : shopKind === "motorcycle" ? "No motorcycle dealer is listed." : shopKind === "upholstery" ? "No upholstery shop is listed." : shopKind === "calipers" ? "No brake shop is listed." : shopKind === "underglow" ? "No underglow shop is listed." : shopKind === "audio" ? "No car audio shop is listed." : "No partner shops are seeded.",
  ]
  if (missing.length) lines.push(`To narrow it, tell me ${missing.join(" and ")}.`)
  yield { type: "suggestions", suggestions }
  yield { type: "text", delta: lines.join(" ") }
}

async function* openaiAssistant(
  messages: ChatMessage[],
  vehicle?: VehicleQuery | null,
  zip?: string | null,
  kind?: "exterior" | "interior" | null,
): AsyncGenerator<AssistantEvent> {
  const model = process.env.OPENAI_ASSISTANT_MODEL || "gpt-4.1-mini"
  yield { type: "meta", source: "openai", model }
  const system = [
    "You are the My Custom Ride build assistant. Use the tools for catalog parts, fitment, and shops.",
    "Recommend only products and shops the tools return. Do not invent businesses, prices, or fitment.",
    "Upholstery notes are a published material price or Katzkin's starting install price. Do not turn a per-yard price into a full install quote.",
    "Do not invent caliper or underglow prices. G2's standard Gold is not Brembo gold. A screen hex is not a G2 custom kit. Underglow laws vary by state.",
    "If fitment source is estimated, say estimated. If shops source is partners, say nearby search is not available and only partner shops are listed.",
    kind === "exterior"
      ? "The studio is in exterior mode. Do not call plan_interior_build. Search wheels, wraps, tint, stance, and other exterior parts. A request such as aggressive JDM is an exterior build."
      : "When the user wants an interior or cabin build under a budget, call plan_interior_build. Recommend one listed part from each of steering wheel, shift knob, seats, and lighting when their published floors fit. Show every line and the total of those floors. Do not stop at seat covers.",
    "Ask one clarifying question when the style, budget, or vehicle is missing.",
    "Keep the reply short.",
    vehicle?.make ? `Confirmed vehicle: ${[vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(" ")}${vehicle.class === "motorcycle" ? " (motorcycle, same plan as a car, no extra fee)" : ""}${vehicle.listed === false ? " (typed in, not from NHTSA; do not claim fitment badges or model-specific parts)" : ""}.` : "No vehicle is confirmed yet.",
    zip ? `ZIP: ${zip}.` : "No ZIP yet.",
  ].join(" ")
  const convo: Record<string, unknown>[] = [
    { role: "system", content: system },
    ...messages.map((message) => ({ role: message.role, content: message.content })),
  ]
  const suggestions: Suggestion[] = []
  let promptTokens = 0
  let completionTokens = 0
  let guard = 0
  try {
  while (guard < 3) {
    guard += 1
    const turnStream = streamTurn(model, convo, (usage) => {
      promptTokens += usage.prompt_tokens ?? 0
      completionTokens += usage.completion_tokens ?? 0
    })
    let step = await turnStream.next()
    let turn: { text: string; calls: { id: string; type: "function"; function: { name: string; arguments: string } }[] } = {
      text: "",
      calls: [],
    }
    while (!step.done) {
      yield { type: "text", delta: step.value }
      step = await turnStream.next()
    }
    turn = step.value
    if (!turn.calls.length) {
      if (suggestions.length) yield { type: "suggestions", suggestions }
      if (!turn.text) yield { type: "text", delta: "I could not draft a build from the catalog." }
      return
    }
    convo.push({ role: "assistant", content: turn.text || null, tool_calls: turn.calls })
    for (const call of turn.calls) {
      const result = await runTool(call.function.name, parseArgs(call.function.arguments), vehicle, zip, suggestions, kind)
      convo.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result) })
    }
    if (suggestions.length) yield { type: "suggestions", suggestions }
  }
  throw new Error("The assistant kept calling tools without an answer.")
  } finally {
    const cost = chatCostUsd(model, promptTokens || completionTokens ? { prompt_tokens: promptTokens, completion_tokens: completionTokens } : null)
    logCostEvent("assistant_cost", { source: "openai", model, usd: cost.usd, note: cost.note })
  }
}

async function* streamTurn(
  model: string,
  messages: Record<string, unknown>[],
  onUsage?: (usage: { prompt_tokens?: number; completion_tokens?: number }) => void,
): AsyncGenerator<string, { text: string; calls: { id: string; type: "function"; function: { name: string; arguments: string } }[] }> {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${readEnv("OPENAI_API_KEY")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      max_tokens: 700,
      tools: TOOLS,
      stream: true,
      stream_options: { include_usage: true },
      messages,
    }),
  })
  if (!response.ok || !response.body) throw new Error(`OpenAI assistant HTTP ${response.status}`)
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  let text = ""
  const calls: { id: string; type: "function"; function: { name: string; arguments: string } }[] = []
  while (true) {
    const chunk = await reader.read()
    if (chunk.done) break
    buffer += decoder.decode(chunk.value, { stream: true })
    const lines = buffer.split("\n")
    buffer = lines.pop() ?? ""
    for (const line of lines) {
      const payload = line.trim()
      if (!payload.startsWith("data:")) continue
      const data = payload.slice(5).trim()
      if (data === "[DONE]") continue
      const json = JSON.parse(data) as {
        usage?: { prompt_tokens?: number; completion_tokens?: number }
        choices?: { delta?: { content?: string; tool_calls?: { index: number; id?: string; function?: { name?: string; arguments?: string } }[] } }[]
      }
      if (json.usage) onUsage?.(json.usage)
      const delta = json.choices?.[0]?.delta
      if (delta?.content) {
        text += delta.content
        yield delta.content
      }
      for (const tool of delta?.tool_calls ?? []) {
        const current = calls[tool.index] ?? { id: tool.id || "", type: "function" as const, function: { name: "", arguments: "" } }
        if (tool.id) current.id = tool.id
        if (tool.function?.name) current.function.name = tool.function.name
        if (tool.function?.arguments) current.function.arguments += tool.function.arguments
        calls[tool.index] = current
      }
    }
  }
  return { text, calls: calls.filter(Boolean) }
}

async function runTool(
  name: string,
  args: Record<string, unknown>,
  vehicle: VehicleQuery | null | undefined,
  zip: string | null | undefined,
  suggestions: Suggestion[],
  kind?: "exterior" | "interior" | null,
) {
  if (name === "search_catalog") {
    const found = await searchCatalog({
      query: typeof args.query === "string" ? args.query : "",
      category: typeof args.category === "string" ? args.category : undefined,
      budgetUsd: typeof args.budgetUsd === "number" ? args.budgetUsd : null,
      vehicle,
    })
    for (const item of found) {
      if (!suggestions.some((existing) => existing.productId === item.productId)) suggestions.push(item)
    }
    return found
  }
  if (name === "check_fitment") {
    return explainFitment({
      ...vehicle,
      productId: typeof args.productId === "string" ? args.productId : undefined,
      size: typeof args.size === "string" ? args.size : null,
    })
  }
  if (name === "plan_interior_build") {
    if (kind === "exterior") {
      return { error: "The studio is in exterior mode, so this stays an exterior build." }
    }
    const budgetUsd = typeof args.budgetUsd === "number" ? args.budgetUsd : 0
    const build = planInteriorBuild({
      query: typeof args.query === "string" ? args.query : "",
      budgetUsd,
      vehicle,
    })
    for (const item of build.lines) {
      if (!suggestions.some((existing) => existing.productId === item.productId)) suggestions.push(item)
    }
    return build
  }
  if (name === "find_shops") {
    return suggestShops({ zip, kind: typeof args.kind === "string" ? args.kind : "wheels" })
  }
  return { error: "unknown tool" }
}

function parseArgs(raw: string) {
  try {
    const value = JSON.parse(raw) as unknown
    return value && typeof value === "object" ? (value as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}
