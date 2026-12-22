import { isDisposableEmailDomain } from "./email-canonical"
import { isProUser } from "./plan-access"
import type { Plan, PlanId } from "./plans"

export const HOLIDAY_PROMO_CAMPAIGN = "holiday-2026"
export const HOLIDAY_PROMO_NAME = "Holiday Study Promo"
/** Runs through 15 January 2027 23:59 WAT (Africa/Lagos, UTC+1). */
export const HOLIDAY_PROMO_END_ISO = "2027-01-15T22:59:59Z"
export const HOLIDAY_PROMO_END_LABEL = "15 January 2027"
export const HOLIDAY_TRIAL_DAYS = 30
/**
 * Internal hard cap for the 1-month free Pro trial.
 * MUST NEVER be displayed to students or returned in student API payloads.
 */
export const HOLIDAY_TRIAL_MAX_SEATS = 50
export const HOLIDAY_TRIAL_COOKIE = "al_hpt_claimed"

const HOLIDAY_PROMO_AMOUNTS: Readonly<Record<PlanId, number>> = {
  weekly: 600,
  monthly: 2000,
  term: 3200,
  annual: 12000,
  jamb_sprint: 4000,
  waec_final: 4800,
  jamb_waec: 7200,
  lifetime: 20000,
}

export function formatNaira(amount: number): string {
  return `₦${amount.toLocaleString("en-NG")}`
}

export function isHolidayPromoActive(
  nowMs = Date.now(),
  env: Readonly<Record<string, string | undefined>> = typeof process !== "undefined" ? process.env : {},
): boolean {
  if (env.AEROLEARN_HOLIDAY_PROMO === "0") return false
  return nowMs <= Date.parse(HOLIDAY_PROMO_END_ISO)
}

export interface EffectivePlanPricing {
  readonly isPromo: boolean
  readonly amount: number
  readonly price: string
  readonly regularAmount: number
  readonly regularPrice: string
  readonly savingsAmount: number
  readonly discountPercent: number
}

export function getEffectivePlanPricing(plan: Plan, nowMs = Date.now()): EffectivePlanPricing {
  const promoActive = isHolidayPromoActive(nowMs)
  const promoAmount = HOLIDAY_PROMO_AMOUNTS[plan.id]
  if (promoActive && typeof promoAmount === "number" && promoAmount < plan.amount) {
    const savingsAmount = plan.amount - promoAmount
    const discountPercent = Math.round((savingsAmount / plan.amount) * 100)
    return {
      isPromo: true,
      amount: promoAmount,
      price: formatNaira(promoAmount),
      regularAmount: plan.amount,
      regularPrice: plan.price,
      savingsAmount,
      discountPercent,
    }
  }
  return {
    isPromo: false,
    amount: plan.amount,
    price: plan.price,
    regularAmount: plan.amount,
    regularPrice: plan.price,
    savingsAmount: 0,
    discountPercent: 0,
  }
}

export function effectiveExpectedAmount(plan: Plan | null, nowMs = Date.now()): number | null {
  if (!plan) return null
  return getEffectivePlanPricing(plan, nowMs).amount
}

export interface HolidayTrialCampaignState {
  readonly claimedCount: number
  readonly claimedUids: readonly string[]
  readonly emailHashes: readonly string[]
  readonly deviceHashes: readonly string[]
  readonly ipHashes: readonly string[]
}

export type HolidayTrialDecision =
  | { readonly ok: true }
  | {
      readonly ok: false
      readonly code:
        | "promo_closed"
        | "email_unverified"
        | "disposable_email"
        | "already_pro"
        | "already_claimed"
        | "device_already_used"
        | "network_already_used"
        | "seat_cap_reached"
      /** Student-facing message — NEVER reveals the 50-student seat limit. */
      readonly message: string
      readonly status: 400 | 403 | 409 | 410
    }

export function evaluateHolidayTrialClaim(input: {
  nowMs?: number
  uid: string
  authEmail: string
  emailVerified: boolean
  emailHash: string
  deviceHash: string
  ipHash: string
  hasClaimedCookie: boolean
  profile: Record<string, unknown> | null
  state: HolidayTrialCampaignState
}): HolidayTrialDecision {
  const nowMs = input.nowMs ?? Date.now()
  if (!isHolidayPromoActive(nowMs)) {
    return {
      ok: false,
      code: "promo_closed",
      message: "The Holiday Pro trial offer is currently closed.",
      status: 410,
    }
  }
  if (!input.emailVerified || !input.authEmail) {
    return {
      ok: false,
      code: "email_unverified",
      message: "Confirm your email address first before activating your free Pro month.",
      status: 403,
    }
  }
  if (isDisposableEmailDomain(input.authEmail)) {
    return {
      ok: false,
      code: "disposable_email",
      message: "Temporary or disposable email addresses are not eligible for the free Pro trial.",
      status: 403,
    }
  }
  if (isProUser(input.profile, nowMs)) {
    return {
      ok: false,
      code: "already_pro",
      message: "Your account already has active Pro access.",
      status: 409,
    }
  }
  if (
    input.profile?.holidayTrialClaimedAt ||
    input.profile?.holidayTrialCampaign === HOLIDAY_PROMO_CAMPAIGN ||
    input.profile?.trustPassRequestId ||
    input.state.claimedUids.includes(input.uid) ||
    input.state.emailHashes.includes(input.emailHash)
  ) {
    return {
      ok: false,
      code: "already_claimed",
      message: "This account or email has already used a free Pro trial.",
      status: 409,
    }
  }
  if (input.hasClaimedCookie || (input.deviceHash && input.state.deviceHashes.includes(input.deviceHash))) {
    return {
      ok: false,
      code: "device_already_used",
      message: "A free Pro trial has already been activated on this device. Only one trial is allowed per student.",
      status: 409,
    }
  }
  if (input.ipHash && input.state.ipHashes.includes(input.ipHash)) {
    return {
      ok: false,
      code: "network_already_used",
      message: "A free Pro trial has already been claimed from this network. Only one trial is allowed per student.",
      status: 409,
    }
  }
  if (input.state.claimedCount >= HOLIDAY_TRIAL_MAX_SEATS) {
    return {
      ok: false,
      code: "seat_cap_reached",
      // Intentionally neutral: never mentions 50 or seat counts.
      message: "The Holiday Pro trial offer is no longer available. Holiday Promo discounts on paid plans are still open below.",
      status: 410,
    }
  }
  return { ok: true }
}
