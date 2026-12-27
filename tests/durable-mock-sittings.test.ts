import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"

import {
  getDurableMockOverview,
  isStagedMockSittingEnabled,
  saveDurableMockAnswers,
  startDurableMockSitting,
  submitDurableMockSitting,
  type DurableMockRepository,
  type StoredDurableSitting,
} from "../lib/durable-mock-sittings"
import type { OptionKey } from "../lib/mock-sitting-fixtures"

const ROOT = resolve(__dirname, "..")
const NOW_MS = Date.parse("2026-12-21T12:00:00Z")

interface MockUserDoc {
  learningMode: "exam"
  examType: "JAMB"
  examBoards: Array<"JAMB" | "WAEC">
  subjects: string[]
  onboardingCompleted: true
  subscription: string
  xp: number
  coins: number
  totalQuestionsAnswered: number
  totalQuestionsCorrect: number
  subjectsStudied: string[]
  lastMockExamDate?: string
}

interface MockQuizResultDoc {
  id: string
  userId: string
  source: "mock_exam"
  attemptId: string
  exam: "JAMB" | "WAEC"
  score: number
  totalQuestions: number
  subjects: string[]
}

/**
 * Atomic in-memory repository mirroring supabase/migrations/0004_mock_sittings.sql
 * so we can test the exact cross-sign-in lifecycle end to end.
 */
function createMemoryDurableRepo() {
  const users = new Map<string, MockUserDoc>()
  const sittings = new Map<string, StoredDurableSitting>()
  const quizResults = new Map<string, MockQuizResultDoc>()

  const repo: DurableMockRepository = {
    async getUserProfile(uid) {
      const user = users.get(uid)
      return user ? { ...user } : null
    },
    async listUserSittings(uid, limit) {
      return Array.from(sittings.values())
        .filter((s) => s.userId === uid)
        .sort((a, b) => b.startedAtIso.localeCompare(a.startedAtIso))
        .slice(0, limit)
    },
    async getSittingById(attemptId) {
      const found = sittings.get(attemptId)
      return found ? { ...found, answers: { ...found.answers } } : null
    },
    async countChargedInWeek(uid, weekKey) {
      return Array.from(sittings.values()).filter(
        (s) => s.userId === uid && s.weekKey === weekKey && s.quotaCharged,
      ).length
    },
    async startSittingAtomic(input) {
      const used = Array.from(sittings.values()).filter(
        (s) => s.userId === input.userId && s.weekKey === input.weekKey && s.quotaCharged,
      ).length

      const byIdem = Array.from(sittings.values()).find(
        (s) => s.userId === input.userId && s.idempotencyKey === input.idempotencyKey,
      )
      if (byIdem) return { outcome: "reused", attemptId: byIdem.id, usedCount: used }

      const active = Array.from(sittings.values()).find(
        (s) =>
          s.userId === input.userId &&
          s.status === "active" &&
          Date.parse(s.expiresAtIso) > Date.parse(input.startedAtIso),
      )
      if (active) return { outcome: "active_exists", attemptId: active.id, usedCount: used }

      if (!input.isPro && used >= input.weeklyLimit) {
        return { outcome: "weekly_limit_reached", attemptId: null, usedCount: used }
      }

      const row: StoredDurableSitting = {
        id: input.id,
        userId: input.userId,
        idempotencyKey: input.idempotencyKey,
        board: input.board,
        mode: input.mode,
        status: "active",
        contentIdentity: input.contentIdentity,
        weekKey: input.weekKey,
        quotaCharged: !input.isPro,
        startedAtIso: input.startedAtIso,
        expiresAtIso: input.expiresAtIso,
        submittedAtIso: null,
        expiredAutoSubmit: false,
        sections: input.sections,
        questions: input.questions,
        answers: {},
        review: null,
      }
      sittings.set(row.id, row)
      return {
        outcome: "created",
        attemptId: row.id,
        usedCount: input.isPro ? used : used + 1,
      }
    },
    async saveAnswersAtomic(input) {
      const row = sittings.get(input.attemptId)
      if (!row) return { outcome: "not_found", answers: {}, expiresAtIso: null }
      if (row.userId !== input.userId) return { outcome: "forbidden", answers: {}, expiresAtIso: null }
      if (row.status === "submitted") {
        return { outcome: "already_submitted", answers: { ...row.answers }, expiresAtIso: row.expiresAtIso }
      }
      if (Date.parse(input.nowIso) >= Date.parse(row.expiresAtIso)) {
        return { outcome: "expired", answers: { ...row.answers }, expiresAtIso: row.expiresAtIso }
      }
      const merged: Record<string, OptionKey> = { ...row.answers, ...input.answers }
      sittings.set(row.id, { ...row, answers: merged })
      return { outcome: "saved", answers: merged, expiresAtIso: row.expiresAtIso }
    },
    async finalizeSittingAtomic(input) {
      const row = sittings.get(input.attemptId)
      if (!row) return { outcome: "not_found", alreadySubmitted: false, review: null }
      if (row.userId !== input.userId) return { outcome: "forbidden", alreadySubmitted: false, review: null }
      if (row.status === "submitted") {
        return { outcome: "ok", alreadySubmitted: true, review: row.review }
      }
      sittings.set(row.id, {
        ...row,
        status: "submitted",
        submittedAtIso: input.nowIso,
        expiredAutoSubmit: input.expiredAutoSubmit,
        review: input.review,
      })

      const resultId = `mock:${row.id}`
      if (!quizResults.has(resultId)) {
        quizResults.set(resultId, {
          id: resultId,
          userId: input.userId,
          source: "mock_exam",
          attemptId: row.id,
          exam: input.board,
          score: input.correctCount,
          totalQuestions: input.totalQuestions,
          subjects: input.subjects,
        })
        const user = users.get(input.userId)
        if (user) {
          user.xp += input.xpGain
          user.coins += input.coinsGain
          user.totalQuestionsAnswered += input.totalQuestions
          user.totalQuestionsCorrect += input.correctCount
          user.subjectsStudied = Array.from(new Set([...user.subjectsStudied, ...input.subjects]))
          user.lastMockExamDate = input.nowIso
        }
      }

      return { outcome: "ok", alreadySubmitted: false, review: input.review }
    },
  }

  return { repo, users, sittings, quizResults }
}

describe("durable mock sitting cross-sign-in lifecycle", () => {
  it("saves subjects, starts mock, reloads same attempt, submits once, and retains result + progress across sign-ins", async () => {
    const { repo, users, quizResults } = createMemoryDurableRepo()

    // 1. Save subjects on synthetic learner A
    users.set("learner-a", {
      learningMode: "exam",
      examType: "JAMB",
      examBoards: ["JAMB", "WAEC"],
      subjects: ["English Language", "Mathematics", "Physics", "Chemistry"],
      onboardingCompleted: true,
      subscription: "free",
      xp: 0,
      coins: 0,
      totalQuestionsAnswered: 0,
      totalQuestionsCorrect: 0,
      subjectsStudied: [],
    })

    // 2. Start a staged mock
    const started = await startDurableMockSitting({
      repo,
      uid: "learner-a",
      board: "JAMB",
      selectedSavedNames: ["English Language", "Mathematics", "Physics", "Chemistry"],
      mode: "quick_demo",
      idempotencyKey: "start-key-1",
      nowMs: NOW_MS,
    })
    assert.equal(started.ok, true)
    if (!started.ok) return

    assert.equal(started.quotaCharged, true)
    assert.equal(started.quota.remaining, 1)
    const activeSerialized = JSON.stringify(started.attempt)
    assert.equal(activeSerialized.includes("correctOption"), false)
    assert.equal(activeSerialized.includes("explanation"), false)

    // 3. Save answers & simulate reload (fresh GET overview + repeat start attempt)
    const q0 = started.attempt.questions[0].id
    const q1 = started.attempt.questions[1].id
    const saveRes = await saveDurableMockAnswers({
      repo,
      uid: "learner-a",
      attemptId: started.attempt.attemptId,
      answers: { [q0]: "a", [q1]: "b" },
      nowMs: NOW_MS + 15_000,
    })
    assert.equal(saveRes.ok, true)

    const reloaded = await getDurableMockOverview({
      repo,
      uid: "learner-a",
      nowMs: NOW_MS + 25_000,
    })
    assert.equal(reloaded.ok, true)
    if (!reloaded.ok) return
    assert.equal(reloaded.activeAttempt?.attemptId, started.attempt.attemptId)
    assert.equal(reloaded.activeAttempt?.savedAnswers[q0], "a")
    assert.equal(reloaded.activeAttempt?.savedAnswers[q1], "b")
    assert.equal(reloaded.activeAttempt?.savedCount, 2)
    assert.ok((reloaded.activeAttempt?.remainingSeconds ?? 0) < started.attempt.durationSeconds)

    // Calling start again while active resumes the exact same attempt without burning a 2nd slot
    const resumeViaStart = await startDurableMockSitting({
      repo,
      uid: "learner-a",
      board: "JAMB",
      selectedSavedNames: ["English Language", "Mathematics", "Physics", "Chemistry"],
      mode: "quick_demo",
      idempotencyKey: "different-key-while-active",
      nowMs: NOW_MS + 30_000,
    })
    assert.equal(resumeViaStart.ok, true)
    if (resumeViaStart.ok) {
      assert.equal(resumeViaStart.reused, true)
      assert.equal(resumeViaStart.quotaCharged, false)
      assert.equal(resumeViaStart.attempt.attemptId, started.attempt.attemptId)
      assert.equal(resumeViaStart.quota.remaining, 1)
    }

    // Cross-user access is forbidden
    const foreignRead = await getDurableMockOverview({
      repo,
      uid: "learner-b",
      attemptId: started.attempt.attemptId,
      nowMs: NOW_MS + 35_000,
    })
    assert.equal(foreignRead.ok, false)
    if (!foreignRead.ok) assert.equal(foreignRead.status, 403)

    // 4. Submit once, then confirm repeat submit is idempotent (no double XP/coins/results)
    const sub1 = await submitDurableMockSitting({
      repo,
      uid: "learner-a",
      attemptId: started.attempt.attemptId,
      nowMs: NOW_MS + 45_000,
    })
    assert.equal(sub1.ok, true)
    if (!sub1.ok) return
    assert.equal(sub1.review.alreadySubmitted, false)
    assert.equal(sub1.review.correctCount, 2)
    assert.equal(sub1.review.totalQuestions, 8)

    const sub2 = await submitDurableMockSitting({
      repo,
      uid: "learner-a",
      attemptId: started.attempt.attemptId,
      nowMs: NOW_MS + 50_000,
    })
    assert.equal(sub2.ok, true)
    if (sub2.ok) {
      assert.equal(sub2.review.alreadySubmitted, true)
      assert.equal(sub2.review.correctCount, 2)
    }

    // 5. Simulate fresh sign-in: read overview, specific attempt review, user progress, and quizResults
    const afterSignIn = await getDurableMockOverview({
      repo,
      uid: "learner-a",
      attemptId: started.attempt.attemptId,
      nowMs: NOW_MS + 120_000,
    })
    assert.equal(afterSignIn.ok, true)
    if (!afterSignIn.ok) return
    assert.equal(afterSignIn.activeAttempt, null)
    assert.equal(afterSignIn.quota.remaining, 1)
    assert.equal(afterSignIn.history.length, 1)
    assert.equal(afterSignIn.history[0].status, "submitted")
    assert.equal(afterSignIn.history[0].correctCount, 2)
    assert.equal(afterSignIn.requestedReview?.attemptId, started.attempt.attemptId)
    assert.equal(afterSignIn.requestedReview?.items.length, 8)

    const persistedUser = users.get("learner-a")!
    assert.equal(persistedUser.xp, 10)
    assert.equal(persistedUser.coins, 4)
    assert.equal(persistedUser.totalQuestionsAnswered, 8)
    assert.equal(persistedUser.totalQuestionsCorrect, 2)
    assert.deepEqual(persistedUser.subjectsStudied, [
      "English Language",
      "Mathematics",
      "Physics",
      "Chemistry",
    ])
    assert.equal(quizResults.size, 1)
  })

  it("stays disabled in production unless explicitly toggled on and leaks zero provider jargon", () => {
    assert.equal(isStagedMockSittingEnabled({ VERCEL_ENV: "production" }), false)
    assert.equal(isStagedMockSittingEnabled({ VERCEL_ENV: "preview" }), true)
    assert.equal(
      isStagedMockSittingEnabled({ VERCEL_ENV: "production", AEROLEARN_STAGED_MOCK_SITTING: "1" }),
      true,
    )
    assert.equal(
      isStagedMockSittingEnabled({ VERCEL_ENV: "preview", AEROLEARN_STAGED_MOCK_SITTING: "0" }),
      false,
    )

    const runnerSrc = readFileSync(
      resolve(ROOT, "components/mock-exams/StagedMockRunner.tsx"),
      "utf8",
    )
    const jargonRe = /\b(aloc|jamb_utme_180|waec_standard_50|preview_quick_8|slug:|preset:|503|429)\b/i
    assert.equal(
      jargonRe.test(runnerSrc),
      false,
      "StagedMockRunner.tsx must not render provider or technical jargon",
    )
  })

  it("applies per-subject year selections and uses clean production labels without staging text", async () => {
    const { repo, users } = createMemoryDurableRepo()
    users.set("learner-y", {
      learningMode: "exam",
      examType: "JAMB",
      examBoards: ["JAMB"],
      subjects: ["English Language", "Mathematics", "Physics", "Chemistry"],
      onboardingCompleted: true,
      subscription: "free",
      xp: 0,
      coins: 0,
      totalQuestionsAnswered: 0,
      totalQuestionsCorrect: 0,
      subjectsStudied: [],
    })

    const started = await startDurableMockSitting({
      repo,
      uid: "learner-y",
      board: "JAMB",
      selectedSavedNames: ["English Language", "Mathematics", "Physics", "Chemistry"],
      subjectYears: {
        english: "mixed",
        mathematics: 2023,
        physics: 2022,
        chemistry: 2024,
      },
      mode: "full",
      idempotencyKey: "year-selection-test-1",
      nowMs: NOW_MS,
    })

    assert.equal(started.ok, true)
    if (!started.ok) return

    assert.equal(started.attempt.contentLabel, "JAMB Timed Mock")
    assert.equal(/staging|sample/i.test(started.attempt.contentLabel), false)

    const bySubject = Object.fromEntries(
      started.attempt.sections.map((s) => [s.subject, s.selectedYear]),
    )
    assert.equal(bySubject.english, "mixed")
    assert.equal(bySubject.mathematics, 2023)
    assert.equal(bySubject.physics, 2022)
    assert.equal(bySubject.chemistry, 2024)

    const mathQuestions = started.attempt.questions.filter((q) => q.subject === "mathematics")
    assert.equal(mathQuestions.length, 40)
    assert.equal(mathQuestions.every((q) => q.year === 2023), true)
  })
})
