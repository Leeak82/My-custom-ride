import type { CreditSnapshot } from "@/lib/dto"
import { money, PLANS } from "@/lib/plans"

export type UpgradeMoment = "last_render" | "out_of_renders"
export type UpgradeOffer = null | { kind: "sign_in" } | { kind: "upgrade"; moment: UpgradeMoment }

type Credits = Pick<CreditSnapshot, "signedIn" | "unlimited" | "planId" | "introRemaining" | "rendersRemaining"> | null | undefined

/** Paid plans and UNLIMITED_RENDER_EMAILS accounts never see the upgrade card. */
export function isFreeAccount(credits: Credits) {
  return Boolean(credits?.signedIn && !credits.unlimited && !credits.planId)
}

/**
 * Which card to show at a paywall moment.
 * - last_render: the render that just succeeded used the last free render (credits are the post-render snapshot).
 * - out_of_renders: the user tapped Render with nothing left (server said guest_used or payment_required).
 */
export function upgradeOfferFor(credits: Credits, moment: UpgradeMoment): UpgradeOffer {
  if (!credits?.signedIn) return moment === "out_of_renders" ? { kind: "sign_in" } : null
  if (!isFreeAccount(credits)) return null
  if (credits.rendersRemaining > 0) return null
  return { kind: "upgrade", moment }
}

/** "X free renders left" near the Render button. Only for signed-in free accounts. */
export function freeRendersLeftLabel(credits: Credits) {
  if (!isFreeAccount(credits) || !credits) return null
  const left = Math.max(0, credits.introRemaining)
  return left === 1 ? "1 free render left" : `${left} free renders left`
}

/** Prices come from the existing plan table that /api/checkout charges. */
export const UPGRADE_PRIMARY = PLANS.driver
export const UPGRADE_PRICES = [PLANS.driver, PLANS.pro].map((plan) => ({
  id: plan.id,
  name: plan.name,
  price: `${money(plan.monthlyCents)}/mo`,
  renders: `${plan.rendersPerMonth} renders`,
}))

/** True only for the render that took a free account from 1+ left to 0 left (not for later free stacked mods). */
export function justUsedLastFreeRender(before: Credits, after: Credits) {
  if (upgradeOfferFor(after, "last_render") === null) return false
  return (before?.rendersRemaining ?? 1) > 0
}
