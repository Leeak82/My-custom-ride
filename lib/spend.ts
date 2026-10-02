import { prisma } from "@/lib/db"
import { guestDailyBudget } from "@/lib/guest-render"

/** Alarm when today's model spend crosses this. Guest medium output is well under it. */
export function dailySpendAlarmUsd() {
  const raw = process.env.DAILY_SPEND_ALARM_USD
  if (raw === undefined || raw.trim() === "") return 25
  const value = Number(raw)
  if (!Number.isFinite(value) || value < 0) return 25
  return value
}

export async function dailySpend(now = new Date()) {
  const start = new Date(now)
  start.setUTCHours(0, 0, 0, 0)
  const [spend, guests] = await Promise.all([
    prisma.render.aggregate({
      where: { demo: false, createdAt: { gte: start } },
      _sum: { costUsd: true },
    }),
    prisma.guestClaim.count({
      where: { status: { in: ["held", "saved"] }, createdAt: { gte: start } },
    }),
  ])
  const spendUsd = Number((spend._sum.costUsd ?? 0).toFixed(2))
  const alarmUsd = dailySpendAlarmUsd()
  const guestBudget = guestDailyBudget()
  return {
    spendUsd,
    alarmUsd,
    alarmed: spendUsd >= alarmUsd,
    guestRenders: guests,
    guestBudget,
    guestAlarm: guestBudget > 0 && guests >= guestBudget,
  }
}
