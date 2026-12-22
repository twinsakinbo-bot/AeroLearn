// Weekly free-tier mock quota tracker anchored to Africa/Lagos (WAT, UTC+1).
// Atomic in-process reservation with idempotency keys and rollback on failed starts.

export const FREE_WEEKLY_MOCK_LIMIT = 2
export const WAT_OFFSET_MS = 60 * 60 * 1_000
const DAY_MS = 24 * 60 * 60 * 1_000
const WEEK_MS = 7 * DAY_MS

export interface WatWeekWindow {
  readonly weekKey: string
  readonly startsAtIso: string
  readonly resetsAtIso: string
  readonly resetsLabel: string
}

export interface MockQuotaStatus {
  readonly limit: number
  readonly used: number
  readonly remaining: number
  readonly isPro: boolean
  readonly weekKey: string
  readonly resetsAtIso: string
  readonly resetsLabel: string
}

export type ReserveSlotResult =
  | {
      ok: true
      charged: boolean
      reused: boolean
      status: MockQuotaStatus
    }
  | {
      ok: false
      reason: "weekly_limit_reached"
      message: string
      status: MockQuotaStatus
    }

/**
 * Computes the Monday 00:00 WAT – next Monday 00:00 WAT window containing `nowMs`.
 * Nigeria (WAT) does not observe Daylight Saving Time, so UTC+1 is exact year-round.
 */
export function getWatWeekWindow(nowMs: number = Date.now()): WatWeekWindow {
  const shiftedMs = nowMs + WAT_OFFSET_MS
  const shiftedDate = new Date(shiftedMs)
  const utcDay = shiftedDate.getUTCDay() // 0=Sun, 1=Mon, ..., 6=Sat
  const daysSinceMonday = (utcDay + 6) % 7

  const mondayMidnightShiftedMs =
    Date.UTC(
      shiftedDate.getUTCFullYear(),
      shiftedDate.getUTCMonth(),
      shiftedDate.getUTCDate() - daysSinceMonday,
    )
  const nextMondayShiftedMs = mondayMidnightShiftedMs + WEEK_MS

  const startsAtMs = mondayMidnightShiftedMs - WAT_OFFSET_MS
  const resetsAtMs = nextMondayShiftedMs - WAT_OFFSET_MS

  const weekKeyDate = new Date(mondayMidnightShiftedMs)
  const yyyy = weekKeyDate.getUTCFullYear()
  const mm = String(weekKeyDate.getUTCMonth() + 1).padStart(2, "0")
  const dd = String(weekKeyDate.getUTCDate()).padStart(2, "0")

  return {
    weekKey: `${yyyy}-${mm}-${dd}-WAT`,
    startsAtIso: new Date(startsAtMs).toISOString(),
    resetsAtIso: new Date(resetsAtMs).toISOString(),
    resetsLabel: "Resets Monday 00:00 WAT",
  }
}

export class MockWeeklyQuotaStore {
  private readonly limit: number
  // learnerId -> weekKey -> Set<idempotencyKey>
  private readonly usage = new Map<string, Map<string, Set<string>>>()

  constructor(limit: number = FREE_WEEKLY_MOCK_LIMIT) {
    this.limit = limit
  }

  private getWeekBucket(learnerId: string, weekKey: string, create: boolean): Set<string> | null {
    let byWeek = this.usage.get(learnerId)
    if (!byWeek) {
      if (!create) return null
      byWeek = new Map<string, Set<string>>()
      this.usage.set(learnerId, byWeek)
    }
    let keys = byWeek.get(weekKey)
    if (!keys) {
      if (!create) return null
      keys = new Set<string>()
      byWeek.set(weekKey, keys)
    }
    return keys
  }

  getStatus(learnerId: string, isPro: boolean, nowMs: number = Date.now()): MockQuotaStatus {
    const window = getWatWeekWindow(nowMs)
    const keys = this.getWeekBucket(learnerId, window.weekKey, false)
    const used = keys ? keys.size : 0
    return {
      limit: this.limit,
      used,
      remaining: isPro ? this.limit : Math.max(0, this.limit - used),
      isPro,
      weekKey: window.weekKey,
      resetsAtIso: window.resetsAtIso,
      resetsLabel: window.resetsLabel,
    }
  }

  reserveSlot(input: {
    learnerId: string
    idempotencyKey: string
    isPro: boolean
    nowMs?: number
  }): ReserveSlotResult {
    const nowMs = input.nowMs ?? Date.now()
    const window = getWatWeekWindow(nowMs)
    const keys = this.getWeekBucket(input.learnerId, window.weekKey, true)!

    // Duplicate retry with the same idempotency key never charges a second slot.
    if (keys.has(input.idempotencyKey)) {
      return {
        ok: true,
        charged: false,
        reused: true,
        status: this.getStatus(input.learnerId, input.isPro, nowMs),
      }
    }

    if (input.isPro) {
      return {
        ok: true,
        charged: false,
        reused: false,
        status: this.getStatus(input.learnerId, true, nowMs),
      }
    }

    if (keys.size >= this.limit) {
      return {
        ok: false,
        reason: "weekly_limit_reached",
        message: `You've used all ${this.limit} free timed mocks for this week. ${window.resetsLabel}.`,
        status: this.getStatus(input.learnerId, false, nowMs),
      }
    }

    keys.add(input.idempotencyKey)
    return {
      ok: true,
      charged: true,
      reused: false,
      status: this.getStatus(input.learnerId, false, nowMs),
    }
  }

  releaseSlot(input: { learnerId: string; idempotencyKey: string; nowMs?: number }): void {
    const nowMs = input.nowMs ?? Date.now()
    const window = getWatWeekWindow(nowMs)
    const keys = this.getWeekBucket(input.learnerId, window.weekKey, false)
    if (keys) {
      keys.delete(input.idempotencyKey)
    }
  }

  resetLearner(learnerId: string): void {
    this.usage.delete(learnerId)
  }
}

export interface LegacyWeeklyMockUsage {
  readonly limit: number
  readonly used: number
  readonly remaining: number
  readonly weekKey: string
  readonly resetsAtIso: string
  readonly resetsLabel: string
}

/**
 * Computes a free learner's current WAT-week mock usage from their `users/{uid}` profile
 * when running on the live fallback runner (before `0004_mock_sittings.sql` is activated).
 * Uses `mockExamWeekCount` for the active WAT week, and counts an existing `lastMockExamDate`
 * inside the active WAT week as 1 used for backward compatibility.
 */
export function getLegacyWeeklyMockUsage(
  profile: Record<string, unknown> | null | undefined,
  nowMs: number = Date.now(),
  limit: number = FREE_WEEKLY_MOCK_LIMIT,
): LegacyWeeklyMockUsage {
  const window = getWatWeekWindow(nowMs)
  let used = 0

  if (profile && typeof profile === "object") {
    if (profile.mockExamWeekKey === window.weekKey) {
      const rawCount = Number(profile.mockExamWeekCount)
      if (Number.isFinite(rawCount) && rawCount > 0) {
        used = Math.floor(rawCount)
      }
    } else if (typeof profile.lastMockExamDate === "string" && profile.lastMockExamDate.trim()) {
      const lastMs = Date.parse(profile.lastMockExamDate)
      const startMs = Date.parse(window.startsAtIso)
      const resetMs = Date.parse(window.resetsAtIso)
      if (Number.isFinite(lastMs) && lastMs >= startMs && lastMs < resetMs) {
        used = 1
      }
    }
  }

  return {
    limit,
    used,
    remaining: Math.max(0, limit - used),
    weekKey: window.weekKey,
    resetsAtIso: window.resetsAtIso,
    resetsLabel: window.resetsLabel,
  }
}

export function buildLegacyWeeklyMockProfilePatch(
  profile: Record<string, unknown> | null | undefined,
  nowMs: number = Date.now(),
  limit: number = FREE_WEEKLY_MOCK_LIMIT,
): {
  lastMockExamDate: string
  mockExamWeekKey: string
  mockExamWeekCount: number
} {
  const current = getLegacyWeeklyMockUsage(profile, nowMs, limit)
  return {
    lastMockExamDate: new Date(nowMs).toISOString(),
    mockExamWeekKey: current.weekKey,
    mockExamWeekCount: current.used + 1,
  }
}

