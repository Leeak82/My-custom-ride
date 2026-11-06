import { createHash } from "crypto"
import { BRAND_NAME, SUPPORT_EMAIL } from "@/lib/brand"
import { sessionSecret } from "@/lib/config"
import { prisma } from "@/lib/db"
import { dailySpend } from "@/lib/spend"
import {
  assistantTopic,
  isAnalyticsEvent,
  sanitizeAnalyticsProps,
  type AnalyticsEventName,
} from "@/lib/analytics-events"

export const CONSENT_COOKIE = "sf_analytics"

export function readConsent(cookieHeader: string | null): "granted" | "denied" | null {
  if (!cookieHeader) return null
  const match = cookieHeader.match(/(?:^|;\s*)sf_analytics=([^;]+)/)
  if (match?.[1] === "granted") return "granted"
  if (match?.[1] === "denied") return "denied"
  return null
}

export function isInsightsAdmin(email: string | null | undefined) {
  if (!email) return false
  const configured = process.env.ADMIN_EMAILS?.trim()
  const allowed = (configured || SUPPORT_EMAIL)
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
  return allowed.includes(email.trim().toLowerCase())
}

export function posthogConfigured() {
  return Boolean(process.env.POSTHOG_KEY?.trim())
}

export async function rememberConsent(input: { deviceId: string; userId: string | null; choice: "granted" | "denied" }) {
  const opted = input.choice === "granted"
  await prisma.device.updateMany({ where: { id: input.deviceId }, data: { analyticsOptIn: opted } })
  if (input.userId) {
    await prisma.user.update({ where: { id: input.userId }, data: { analyticsOptIn: opted } })
  }
}

export async function syncConsentToUser(cookieHeader: string | null, userId: string, deviceId: string | null) {
  const choice = readConsent(cookieHeader)
  if (!choice) return
  await rememberConsent({ deviceId: deviceId || "", userId, choice })
}

export async function trackRequest(request: Request, name: string, props: Record<string, unknown>, subject: string) {
  try {
    if (readConsent(request.headers.get("cookie")) !== "granted") return { recorded: false as const }
    return await recordEvent({ name, props, subject })
  } catch (error) {
    console.error(JSON.stringify({ event: "analytics_failed", message: error instanceof Error ? error.message : "error" }))
    return { recorded: false as const }
  }
}

/** Records only when this browser or account already opted in. No-op otherwise, and when PostHog has no key. */
export async function trackOptedInDevice(input: { deviceId: string; userId?: string | null; name: string; props: Record<string, unknown> }) {
  try {
    const device = await prisma.device.findUnique({ where: { id: input.deviceId }, select: { analyticsOptIn: true } })
    let opted = Boolean(device?.analyticsOptIn)
    if (!opted && input.userId) {
      const user = await prisma.user.findUnique({ where: { id: input.userId }, select: { analyticsOptIn: true } })
      opted = Boolean(user?.analyticsOptIn)
    }
    if (!opted) return { recorded: false as const }
    return await recordEvent({ name: input.name, props: input.props, subject: input.deviceId })
  } catch (error) {
    console.error(JSON.stringify({ event: "analytics_failed", message: error instanceof Error ? error.message : "error" }))
    return { recorded: false as const }
  }
}

export async function trackOptedInUser(userId: string, name: string, props: Record<string, unknown>) {
  try {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { analyticsOptIn: true } })
    if (!user?.analyticsOptIn) return { recorded: false as const }
    const device = await prisma.device.findFirst({ where: { userId }, orderBy: { createdAt: "desc" } })
    return await recordEvent({ name, props, subject: device?.id || userId })
  } catch (error) {
    console.error(JSON.stringify({ event: "analytics_failed", message: error instanceof Error ? error.message : "error" }))
    return { recorded: false as const }
  }
}

export async function recordEvent(input: { name: string; props: Record<string, unknown>; subject: string }) {
  const props = sanitizeAnalyticsProps(input.name, input.props)
  if (!props) return { recorded: false as const }
  const subject = hashSubject(input.subject)
  await prisma.analyticsEvent.create({
    data: { name: input.name, subject, propsJson: JSON.stringify(props) },
  })
  await forwardPostHog(subject, input.name, props)
  return { recorded: true as const }
}

export async function insightsReport() {
  const since = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000)
  const rows = await prisma.analyticsEvent.findMany({
    where: { createdAt: { gte: since } },
    orderBy: { createdAt: "desc" },
    take: 5000,
  })
  const parsed = rows.map((row) => ({
    name: row.name,
    subject: row.subject,
    props: JSON.parse(row.propsJson) as Record<string, string | number>,
    createdAt: row.createdAt,
  }))
  const count = (name: string) => parsed.filter((row) => row.name === name).length
  const countAny = (names: string[]) => names.reduce((sum, name) => sum + count(name), 0)
  const people = (name: string) => new Set(parsed.filter((row) => row.name === name).map((row) => row.subject)).size
  const peopleAny = (names: string[]) => new Set(parsed.filter((row) => names.includes(row.name)).map((row) => row.subject)).size
  const top = (name: string, key: string) => rank(parsed.filter((row) => row.name === name).map((row) => String(row.props[key] || "")).filter(Boolean))
  const vehicles = rank(
    parsed
      .filter((row) => row.name === "vehicle_selected")
      .map((row) => [row.props.year, row.props.make, row.props.model, row.props.type].filter(Boolean).join(" "))
      .filter(Boolean),
  )
  const signedUp = people("sign_up")
  const purchased = people("plan_purchased")
  const funnelSteps: { step: string; names: string[] }[] = [
    { step: "Upload", names: ["upload", "photo_uploaded"] },
    { step: "Render", names: ["render_completed", "render_succeeded"] },
    { step: "Buy click", names: ["buy_link_clicked"] },
    { step: "Quote", names: ["shop_quote_requested", "quote_requested"] },
  ]
  const funnel = funnelSteps.map((item) => ({ step: item.step, events: countAny(item.names), people: peopleAny(item.names) }))
  const weekMap = new Map<string, Map<string, number>>()
  for (const row of parsed) {
    if (row.name !== "part_chosen") continue
    const category = String(row.props.category || "")
    if (!category) continue
    const week = isoWeek(row.createdAt)
    const bucket = weekMap.get(week) ?? new Map<string, number>()
    bucket.set(category, (bucket.get(category) ?? 0) + 1)
    weekMap.set(week, bucket)
  }
  const weeks = [...weekMap.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .slice(0, 8)
    .flatMap(([week, categories]) =>
      [...categories.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([category, events]) => ({ week, category, events })),
    )
  return {
    posthog: posthogConfigured(),
    windowDays: 90,
    topCategories: top("part_chosen", "category"),
    topParts: top("part_chosen", "part"),
    topVehicles: vehicles,
    funnel,
    conversion: {
      signedUp,
      purchased,
      rate: signedUp ? purchased / signedUp : null,
    },
    weeks,
    retailers: top("buy_link_clicked", "retailer"),
    totals: {
      rendersStarted: count("render_started"),
      rendersCompleted: countAny(["render_completed", "render_succeeded"]),
      rendersSucceeded: count("render_succeeded"),
      rendersFailed: count("render_failed"),
      churn: count("churn"),
    },
    spend: await dailySpend(),
  }
}

export function topicForAssistant(messages: Array<{ role?: string; content?: string }>) {
  const last = [...messages].reverse().find((message) => message.role === "user" && message.content)
  return assistantTopic(last?.content || "")
}

async function forwardPostHog(distinctId: string, name: string, props: Record<string, string | number>) {
  const key = process.env.POSTHOG_KEY?.trim()
  if (!key || !isAnalyticsEvent(name)) return
  const host = (process.env.POSTHOG_HOST || "https://us.i.posthog.com").replace(/\/$/, "")
  const response = await fetch(`${host}/capture/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: key,
      event: name,
      distinct_id: distinctId,
      properties: { ...props, app: BRAND_NAME, $process_person_profile: false },
    }),
  })
  if (!response.ok) {
    console.error(JSON.stringify({ event: "posthog_failed", status: response.status }))
  }
}

function hashSubject(subject: string) {
  const secret = Buffer.from(sessionSecret()).toString("base64url")
  return createHash("sha256").update(`${secret}:${subject}`).digest("hex")
}

function rank(values: string[]) {
  const counts = new Map<string, number>()
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 8)
    .map(([name, events]) => ({ name, events }))
}

function isoWeek(date: Date) {
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  const day = utc.getUTCDay() || 7
  utc.setUTCDate(utc.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1))
  const week = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
  return `${utc.getUTCFullYear()}-W${String(week).padStart(2, "0")}`
}

export type InsightsReport = Awaited<ReturnType<typeof insightsReport>>
export type { AnalyticsEventName }
