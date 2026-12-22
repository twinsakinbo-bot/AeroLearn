import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"

import {
  ALOC_JAMB_PRESET,
  JAMB_EXAM_SECONDS,
  WAEC_EXAM_SECONDS,
  WAEC_OBJECTIVE_PRESET,
  admitAlocJambSitting,
  admitWaecObjectiveSitting,
} from "../lib/mock-sitting-admission"
import {
  FREE_WEEKLY_MOCK_LIMIT,
  MockWeeklyQuotaStore,
  buildLegacyWeeklyMockProfilePatch,
  getLegacyWeeklyMockUsage,
  getWatWeekWindow,
} from "../lib/mock-quota"
import { buildFixtureSittingQuestions } from "../lib/mock-sitting-fixtures"
import { MockSittingEngine } from "../lib/mock-sitting-engine"
import type { SavedLearnerProfile } from "../lib/mock-subject-matcher"

const ROOT = resolve(__dirname, "..")
const NOW_MS = Date.parse("2026-12-21T12:00:00Z") // Monday 13:00 WAT

const JAMB_PROFILE: SavedLearnerProfile = {
  learningMode: "exam",
  classLevel: null,
  examType: "JAMB",
  examBoards: ["JAMB", "WAEC"],
  hasExplicitExamBoards: true,
  subjects: ["English Language", "Mathematics", "Physics", "Chemistry"],
}

const JSS3_PROFILE: SavedLearnerProfile = {
  learningMode: "school",
  classLevel: "JSS 3",
  examType: null,
  examBoards: [],
  hasExplicitExamBoards: true,
  juniorExitPrep: true,
  subjects: ["English Language", "Mathematics", "Basic Science"],
}

describe("mock sitting admission contracts", () => {
  it("admits a valid 180-question JAMB sitting (60 English + 40x3 electives)", () => {
    const built = buildFixtureSittingQuestions({
      board: "JAMB",
      electives: ["mathematics", "physics", "chemistry"],
      mode: "full",
      sessionId: "adm-jamb-ok",
    })
    assert.equal(built.questions.length, 180)
    assert.equal(new Set(built.questions.map((q) => q.id)).size, 180)

    const result = admitAlocJambSitting({
      electives: ["mathematics", "physics", "chemistry"],
      session: {
        data: {
          sessionId: "adm-jamb-ok",
          preset: ALOC_JAMB_PRESET,
          totalQuestions: 180,
          expiresAt: new Date(NOW_MS + 9_000 * 1_000).toISOString(),
        },
      },
      questions: { data: built.questions },
      nowMs: NOW_MS,
    })

    assert.equal(result.ok, true)
    if (result.ok) {
      assert.equal(result.assessmentSeconds, JAMB_EXAM_SECONDS)
      assert.deepEqual(
        result.sections.map((s) => [s.subject, s.count, s.startIndex, s.endIndexExclusive]),
        [
          ["english", 60, 0, 60],
          ["mathematics", 40, 60, 100],
          ["physics", 40, 100, 140],
          ["chemistry", 40, 140, 180],
        ],
      )
    }
  })

  it("rejects bad electives, short TTL, duplicates, unrendered media, broken passages, and unverified provenance", () => {
    const built = buildFixtureSittingQuestions({
      board: "JAMB",
      electives: ["mathematics", "physics", "chemistry"],
      mode: "full",
      sessionId: "adm-jamb-bad",
    })
    const okSession = {
      data: {
        sessionId: "adm-jamb-bad",
        preset: ALOC_JAMB_PRESET,
        totalQuestions: 180,
        expiresAt: new Date(NOW_MS + JAMB_EXAM_SECONDS * 1_000).toISOString(),
      },
    }

    assert.deepEqual(
      admitAlocJambSitting({ electives: ["english", "physics", "chemistry"], session: okSession, questions: { data: built.questions }, nowMs: NOW_MS }),
      { ok: false, reason: "bad-subject-selection" },
    )
    assert.deepEqual(
      admitAlocJambSitting({
        electives: ["mathematics", "physics", "chemistry"],
        session: { data: { ...okSession.data, expiresAt: new Date(NOW_MS + 60_000).toISOString() } },
        questions: { data: built.questions },
        nowMs: NOW_MS,
      }),
      { ok: false, reason: "insufficient-session-time" },
    )

    const dup = built.questions.map((q, i) => (i === 1 ? { ...q, id: built.questions[0].id } : q))
    assert.deepEqual(
      admitAlocJambSitting({ electives: ["mathematics", "physics", "chemistry"], session: okSession, questions: { data: dup }, nowMs: NOW_MS }),
      { ok: false, reason: "duplicate-question" },
    )

    const media = built.questions.map((q, i) => (i === 5 ? { ...q, text: "Look <img src='x'>" } : q))
    assert.deepEqual(
      admitAlocJambSitting({ electives: ["mathematics", "physics", "chemistry"], session: okSession, questions: { data: media }, nowMs: NOW_MS }),
      { ok: false, reason: "unsupported-media" },
    )

    const badPassage = built.questions.map((q, i) => (i === 1 ? { ...q, section: "Different text" } : q))
    assert.deepEqual(
      admitAlocJambSitting({ electives: ["mathematics", "physics", "chemistry"], session: okSession, questions: { data: badPassage }, nowMs: NOW_MS }),
      { ok: false, reason: "incomplete-passage" },
    )

    const unverified = built.questions.map((q, i) => (i === 2 ? { ...q, provenance: { contentSource: "ai", reviewStatus: "draft" } } : q))
    assert.deepEqual(
      admitAlocJambSitting({ electives: ["mathematics", "physics", "chemistry"], session: okSession, questions: { data: unverified }, nowMs: NOW_MS }),
      { ok: false, reason: "unverified-provenance" },
    )
  })

  it("admits a valid 50-question WAEC objective sitting and rejects wrong section subject", () => {
    const built = buildFixtureSittingQuestions({
      board: "WAEC",
      waecSubject: "physics",
      mode: "full",
      sessionId: "adm-waec-ok",
    })
    assert.equal(built.questions.length, 50)
    const okSession = {
      data: {
        sessionId: "adm-waec-ok",
        preset: WAEC_OBJECTIVE_PRESET,
        totalQuestions: 50,
        expiresAt: new Date(NOW_MS + WAEC_EXAM_SECONDS * 1_000).toISOString(),
      },
    }
    const ok = admitWaecObjectiveSitting({ subject: "physics", session: okSession, questions: { data: built.questions }, nowMs: NOW_MS })
    assert.equal(ok.ok, true)

    const wrong = admitWaecObjectiveSitting({ subject: "chemistry", session: okSession, questions: { data: built.questions }, nowMs: NOW_MS })
    assert.deepEqual(wrong, { ok: false, reason: "wrong-subject-section" })
  })
})

describe("WAT weekly mock quota", () => {
  it("allows 2 unique free starts per week, blocks the 3rd, allows Pro unlimited, and resets Monday 00:00 WAT", () => {
    const quota = new MockWeeklyQuotaStore(FREE_WEEKLY_MOCK_LIMIT)
    // Sunday 23:59 WAT (2026-12-20T22:59:00Z)
    const sundayLateMs = Date.parse("2026-12-20T22:59:00Z")
    // Monday 00:00 WAT (2026-12-20T23:00:00Z)
    const mondayStartMs = Date.parse("2026-12-20T23:00:00Z")

    assert.notEqual(getWatWeekWindow(sundayLateMs).weekKey, getWatWeekWindow(mondayStartMs).weekKey)
    assert.equal(getWatWeekWindow(sundayLateMs).resetsLabel, "Resets Monday 00:00 WAT")

    const r1 = quota.reserveSlot({ learnerId: "u1", idempotencyKey: "k1", isPro: false, nowMs: sundayLateMs })
    assert.equal(r1.ok, true)
    assert.equal(r1.ok && r1.status.remaining, 1)

    // Idempotent duplicate retry never consumes a second slot.
    const r1Dup = quota.reserveSlot({ learnerId: "u1", idempotencyKey: "k1", isPro: false, nowMs: sundayLateMs })
    assert.equal(r1Dup.ok, true)
    assert.equal(r1Dup.ok && r1Dup.charged, false)
    assert.equal(r1Dup.ok && r1Dup.status.remaining, 1)

    const r2 = quota.reserveSlot({ learnerId: "u1", idempotencyKey: "k2", isPro: false, nowMs: sundayLateMs })
    assert.equal(r2.ok, true)
    assert.equal(r2.ok && r2.status.remaining, 0)

    const r3 = quota.reserveSlot({ learnerId: "u1", idempotencyKey: "k3", isPro: false, nowMs: sundayLateMs })
    assert.equal(r3.ok, false)
    if (!r3.ok) {
      assert.equal(r3.reason, "weekly_limit_reached")
      assert.ok(r3.message.includes("Monday 00:00 WAT"))
    }

    // Pro bypasses the limit.
    const proTry = quota.reserveSlot({ learnerId: "u1", idempotencyKey: "k-pro", isPro: true, nowMs: sundayLateMs })
    assert.equal(proTry.ok, true)

    // Rollover at Monday 00:00 WAT restores 2 remaining slots.
    assert.equal(quota.getStatus("u1", false, mondayStartMs).remaining, 2)
  })

  it("enforces 2 free mocks per WAT week on live profile fallback and migrates lastMockExamDate", () => {
    const sundayLateMs = Date.parse("2026-12-20T22:55:00Z") // 23:55 WAT Sunday
    const mondayStartMs = Date.parse("2026-12-20T23:00:00Z") // 00:00 WAT Monday

    // Fresh profile starts with 0 used, 2 remaining.
    const fresh = getLegacyWeeklyMockUsage({}, sundayLateMs)
    assert.equal(fresh.used, 0)
    assert.equal(fresh.remaining, 2)

    // Existing profile with a legacy lastMockExamDate inside the current WAT week counts as 1 used (still allows 2nd mock).
    const legacyOne = getLegacyWeeklyMockUsage(
      { lastMockExamDate: "2026-12-18T10:00:00Z" },
      sundayLateMs,
    )
    assert.equal(legacyOne.used, 1)
    assert.equal(legacyOne.remaining, 1)

    // Starting the 2nd mock writes count=2 and blocks a 3rd mock in the same WAT week.
    const patch2 = buildLegacyWeeklyMockProfilePatch(
      { lastMockExamDate: "2026-12-18T10:00:00Z" },
      sundayLateMs,
    )
    assert.equal(patch2.mockExamWeekCount, 2)
    const afterTwo = getLegacyWeeklyMockUsage(patch2, sundayLateMs)
    assert.equal(afterTwo.used, 2)
    assert.equal(afterTwo.remaining, 0)

    // Monday 00:00 WAT rollover resets cleanly back to 2 remaining.
    const nextWeek = getLegacyWeeklyMockUsage(patch2, mondayStartMs)
    assert.equal(nextWeek.used, 0)
    assert.equal(nextWeek.remaining, 2)
  })
})

describe("mock sitting engine security & lifecycle", () => {
  it("charges 0 slots on ineligible, catalog failure, and admission failure, and hides answers while active", () => {
    const engine = new MockSittingEngine(2)

    const blocked = engine.startSitting({
      learnerId: "student-a",
      profile: JSS3_PROFILE,
      board: "JAMB",
      selectedSavedNames: ["English Language", "Mathematics", "Physics", "Chemistry"],
      mode: "quick_demo",
      idempotencyKey: "jss3-blocked",
      isPro: false,
      nowMs: NOW_MS,
    })
    assert.equal(blocked.ok, false)
    assert.equal(blocked.quotaCharged, false)
    assert.equal(blocked.quota.remaining, 2)

    const failedCatalog = engine.startSitting({
      learnerId: "student-a",
      profile: JAMB_PROFILE,
      board: "JAMB",
      selectedSavedNames: ["English Language", "Mathematics", "Physics", "Chemistry"],
      mode: "quick_demo",
      idempotencyKey: "cat-timeout",
      isPro: false,
      scenario: "lookup_timeout",
      nowMs: NOW_MS,
    })
    assert.equal(failedCatalog.ok, false)
    assert.equal(failedCatalog.quotaCharged, false)
    assert.equal(failedCatalog.quota.remaining, 2)

    const failedAdmission = engine.startSitting({
      learnerId: "student-a",
      profile: JAMB_PROFILE,
      board: "JAMB",
      selectedSavedNames: ["English Language", "Mathematics", "Physics", "Chemistry"],
      mode: "quick_demo",
      idempotencyKey: "bad-adm",
      isPro: false,
      injectInvalidQuestion: true,
      nowMs: NOW_MS,
    })
    assert.equal(failedAdmission.ok, false)
    assert.equal(failedAdmission.quotaCharged, false)
    assert.equal(failedAdmission.quota.remaining, 2)

    const started = engine.startSitting({
      learnerId: "student-a",
      profile: JAMB_PROFILE,
      board: "JAMB",
      selectedSavedNames: ["English Language", "Mathematics", "Physics", "Chemistry"],
      mode: "quick_demo",
      idempotencyKey: "good-1",
      isPro: false,
      nowMs: NOW_MS,
    })
    assert.equal(started.ok, true)
    if (!started.ok) return

    // Active payload must NEVER contain answer keys or worked explanations.
    const serialized = JSON.stringify(started.attempt)
    assert.equal(serialized.includes("correctOption"), false)
    assert.equal(serialized.includes("explanation"), false)
    assert.equal(started.quota.remaining, 1)

    // Duplicate retry reuses sitting without charging another slot.
    const retry = engine.startSitting({
      learnerId: "student-a",
      profile: JAMB_PROFILE,
      board: "JAMB",
      selectedSavedNames: ["English Language", "Mathematics", "Physics", "Chemistry"],
      mode: "quick_demo",
      idempotencyKey: "good-1",
      isPro: false,
      nowMs: NOW_MS + 5_000,
    })
    assert.equal(retry.ok, true)
    if (retry.ok) {
      assert.equal(retry.reused, true)
      assert.equal(retry.quotaCharged, false)
      assert.equal(retry.attempt.attemptId, started.attempt.attemptId)
      assert.equal(retry.quota.remaining, 1)
    }

    // Cross-learner read/save/submit must be forbidden.
    assert.equal(engine.getAttemptState({ learnerId: "student-b", attemptId: started.attempt.attemptId, isPro: false, nowMs: NOW_MS }).ok, false)
    assert.equal(engine.saveAnswers({ learnerId: "student-b", attemptId: started.attempt.attemptId, answers: {}, nowMs: NOW_MS }).ok, false)
    assert.equal(engine.submitSitting({ learnerId: "student-b", attemptId: started.attempt.attemptId, nowMs: NOW_MS }).ok, false)

    // Save answer & confirm reload state preserves it.
    const q0 = started.attempt.questions[0].id
    const q1 = started.attempt.questions[1].id
    const save = engine.saveAnswers({
      learnerId: "student-a",
      attemptId: started.attempt.attemptId,
      answers: { [q0]: "a", [q1]: "c" },
      nowMs: NOW_MS + 10_000,
    })
    assert.equal(save.ok, true)

    const resumed = engine.getAttemptState({ learnerId: "student-a", attemptId: started.attempt.attemptId, isPro: false, nowMs: NOW_MS + 15_000 })
    assert.equal(resumed.ok, true)
    if (resumed.ok && resumed.state === "active") {
      assert.equal(resumed.attempt.savedAnswers[q0], "a")
      assert.equal(resumed.attempt.savedAnswers[q1], "c")
      assert.equal(resumed.attempt.savedCount, 2)
    }

    // Submit once & double-submit returns exact same score idempotently.
    const firstSubmit = engine.submitSitting({ learnerId: "student-a", attemptId: started.attempt.attemptId, nowMs: NOW_MS + 20_000 })
    const secondSubmit = engine.submitSitting({ learnerId: "student-a", attemptId: started.attempt.attemptId, nowMs: NOW_MS + 25_000 })
    assert.equal(firstSubmit.ok, true)
    assert.equal(secondSubmit.ok, true)
    if (firstSubmit.ok && secondSubmit.ok) {
      assert.equal(firstSubmit.review.alreadySubmitted, false)
      assert.equal(secondSubmit.review.alreadySubmitted, true)
      assert.equal(firstSubmit.review.correctCount, secondSubmit.review.correctCount)
      assert.equal(firstSubmit.review.totalQuestions, 8)
      assert.equal(firstSubmit.review.unansweredCount, 6)
    }
  })

  it("auto-grades saved answers when time expires", () => {
    const engine = new MockSittingEngine(2)
    const started = engine.startSitting({
      learnerId: "student-exp",
      profile: JAMB_PROFILE,
      board: "JAMB",
      selectedSavedNames: ["English Language", "Mathematics", "Physics", "Chemistry"],
      mode: "quick_demo",
      idempotencyKey: "exp-1",
      isPro: false,
      nowMs: NOW_MS,
    })
    assert.equal(started.ok, true)
    if (!started.ok) return

    const q0 = started.attempt.questions[0].id
    engine.saveAnswers({
      learnerId: "student-exp",
      attemptId: started.attempt.attemptId,
      answers: { [q0]: "a" },
      nowMs: NOW_MS + 10_000,
    })

    // Query after 5-minute expiration.
    const afterExpiry = engine.getAttemptState({
      learnerId: "student-exp",
      attemptId: started.attempt.attemptId,
      isPro: false,
      nowMs: NOW_MS + 305_000,
    })
    assert.equal(afterExpiry.ok, true)
    if (afterExpiry.ok) {
      assert.equal(afterExpiry.state, "submitted")
      if (afterExpiry.state === "submitted") {
        assert.equal(afterExpiry.review.expiredAutoSubmit, true)
        assert.equal(afterExpiry.review.correctCount, 1)
      }
    }
  })

  it("leaks zero provider or internal jargon in timed mock UI copy", () => {
    const uiSource = readFileSync(
      resolve(ROOT, "components/mock-exams/TimedMockPreviewHarness.tsx"),
      "utf8",
    )
    const jargonRe = /\b(aloc|jamb_utme_180|waec_standard_50|preview_quick_8|slug:|preset:|503|429)\b/i
    assert.equal(
      jargonRe.test(uiSource),
      false,
      "TimedMockPreviewHarness.tsx must not render provider or technical jargon",
    )
  })
})
