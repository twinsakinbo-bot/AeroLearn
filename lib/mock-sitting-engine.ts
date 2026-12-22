import {
  fetchSimulatedAlocCatalog,
  type AlocCatalogScenario,
} from "./aloc-catalog-adapter"
import {
  ALOC_JAMB_PRESET,
  JAMB_EXAM_SECONDS,
  QUICK_PREVIEW_PRESET,
  QUICK_PREVIEW_SECONDS,
  WAEC_EXAM_SECONDS,
  WAEC_OBJECTIVE_PRESET,
  admitAlocJambSitting,
  admitQuickPreviewSitting,
  admitWaecObjectiveSitting,
  type AdmittedSection,
} from "./mock-sitting-admission"
import {
  buildFixtureSittingQuestions,
  type FixtureMockQuestion,
  type OptionKey,
} from "./mock-sitting-fixtures"
import {
  FREE_WEEKLY_MOCK_LIMIT,
  MockWeeklyQuotaStore,
  type MockQuotaStatus,
} from "./mock-quota"
import { ALOC_SUBJECT_LABELS, type MockExamBoard } from "./mock-subject-catalog"
import {
  evaluateSittingSelection,
  matchSavedSubjectsForBoard,
  resolveMockEligibility,
  savedSubjectsForBoard,
  type SavedLearnerProfile,
} from "./mock-subject-matcher"

export type SittingMode = "quick_demo" | "full"
export type SittingStatus = "active" | "submitted"

export interface ClientSittingQuestion {
  readonly id: string
  readonly index: number
  readonly subject: string
  readonly subjectLabel: string
  readonly year?: number
  readonly topicId: string
  readonly topicTitle: string
  readonly text: string
  readonly options: Readonly<Record<OptionKey, string>>
  readonly passage?: {
    readonly category: string
    readonly text: string
  }
}

export interface ClientSittingView {
  readonly attemptId: string
  readonly ownerId: string
  readonly board: "JAMB" | "WAEC"
  readonly mode: SittingMode
  readonly status: "active"
  readonly contentLabel: string
  readonly startedAtIso: string
  readonly expiresAtIso: string
  readonly durationSeconds: number
  readonly remainingSeconds: number
  readonly sections: readonly {
    readonly subject: string
    readonly label: string
    readonly count: number
    readonly startIndex: number
    readonly endIndexExclusive: number
    readonly selectedYear?: number | "mixed"
  }[]
  readonly questions: readonly ClientSittingQuestion[]
  readonly savedAnswers: Readonly<Record<string, OptionKey>>
  readonly savedCount: number
}

export interface ReviewQuestionItem {
  readonly id: string
  readonly index: number
  readonly subject: string
  readonly subjectLabel: string
  readonly year?: number
  readonly topicId: string
  readonly topicTitle: string
  readonly text: string
  readonly options: Readonly<Record<OptionKey, string>>
  readonly passage?: {
    readonly category: string
    readonly text: string
  }
  readonly selectedOption: OptionKey | null
  readonly correctOption: OptionKey
  readonly isCorrect: boolean
  readonly explanation: string
}

export interface SubjectScoreSummary {
  readonly subject: string
  readonly subjectLabel: string
  readonly total: number
  readonly correct: number
  readonly unanswered: number
  readonly percentage: number
}

export interface TopicGapSummary {
  readonly topicId: string
  readonly topicTitle: string
  readonly subjectLabel: string
  readonly attempted: number
  readonly correct: number
  readonly percentage: number
}

export interface SittingReviewResult {
  readonly attemptId: string
  readonly ownerId: string
  readonly board: "JAMB" | "WAEC"
  readonly mode: SittingMode
  readonly status: "submitted"
  readonly contentLabel: string
  readonly startedAtIso: string
  readonly submittedAtIso: string
  readonly expiredAutoSubmit: boolean
  readonly alreadySubmitted: boolean
  readonly correctCount: number
  readonly incorrectCount: number
  readonly unansweredCount: number
  readonly totalQuestions: number
  readonly percentage: number
  readonly bySubject: readonly SubjectScoreSummary[]
  readonly byTopic: readonly TopicGapSummary[]
  readonly items: readonly ReviewQuestionItem[]
}

export interface LearnerAttemptSummary {
  readonly attemptId: string
  readonly board: "JAMB" | "WAEC"
  readonly mode: SittingMode
  readonly status: SittingStatus
  readonly startedAtIso: string
  readonly submittedAtIso: string | null
  readonly correctCount: number | null
  readonly totalQuestions: number
  readonly percentage: number | null
}

interface StoredAttempt {
  readonly attemptId: string
  readonly ownerId: string
  readonly idempotencyKey: string
  readonly board: "JAMB" | "WAEC"
  readonly mode: SittingMode
  readonly startedAtMs: number
  readonly expiresAtMs: number
  readonly durationSeconds: number
  readonly sections: readonly AdmittedSection[]
  readonly questions: readonly FixtureMockQuestion[]
  answers: Record<string, OptionKey>
  status: SittingStatus
  submittedAtMs: number | null
  expiredAutoSubmit: boolean
  cachedReview: SittingReviewResult | null
}

const VALID_OPTIONS = new Set<string>(["a", "b", "c", "d"])

function subjectLabelFor(slug: string): string {
  return ALOC_SUBJECT_LABELS[slug] ?? slug.charAt(0).toUpperCase() + slug.slice(1)
}

function contentLabelFor(board: "JAMB" | "WAEC", mode: SittingMode): string {
  if (mode === "quick_demo") {
    return `Sample ${board} timed mock (preview · 8 questions)`
  }
  return `Sample ${board} timed mock (preview · full length)`
}

function toClientSittingView(attempt: StoredAttempt, nowMs: number): ClientSittingView {
  const remainingSeconds = Math.max(0, Math.ceil((attempt.expiresAtMs - nowMs) / 1_000))
  // Explicitly construct each question WITHOUT correctOption or explanation.
  const questions: ClientSittingQuestion[] = attempt.questions.map((item, index) => ({
    id: item.id,
    index,
    subject: item.subject,
    subjectLabel: subjectLabelFor(item.subject),
    topicId: item.topicId,
    topicTitle: item.topicTitle,
    text: item.text,
    options: {
      a: item.options.a,
      b: item.options.b,
      c: item.options.c,
      d: item.options.d,
    },
    ...(item.hasPassage && item.category && item.section
      ? { passage: { category: item.category, text: item.section } }
      : {}),
  }))

  const savedAnswers = { ...attempt.answers }
  return {
    attemptId: attempt.attemptId,
    ownerId: attempt.ownerId,
    board: attempt.board,
    mode: attempt.mode,
    status: "active",
    contentLabel: contentLabelFor(attempt.board, attempt.mode),
    startedAtIso: new Date(attempt.startedAtMs).toISOString(),
    expiresAtIso: new Date(attempt.expiresAtMs).toISOString(),
    durationSeconds: attempt.durationSeconds,
    remainingSeconds,
    sections: attempt.sections.map((section) => ({
      ...section,
      label: subjectLabelFor(section.subject),
    })),
    questions,
    savedAnswers,
    savedCount: Object.keys(savedAnswers).length,
  }
}

function buildReviewResult(
  attempt: StoredAttempt,
  submittedAtMs: number,
  expiredAutoSubmit: boolean,
  alreadySubmitted: boolean,
): SittingReviewResult {
  let correctCount = 0
  let incorrectCount = 0
  let unansweredCount = 0

  const subjectMap = new Map<
    string,
    { total: number; correct: number; unanswered: number }
  >()
  const topicMap = new Map<
    string,
    { topicTitle: string; subjectLabel: string; attempted: number; correct: number }
  >()

  const items: ReviewQuestionItem[] = attempt.questions.map((question, index) => {
    const selectedOption = attempt.answers[question.id] ?? null
    const isCorrect = selectedOption === question.correctOption
    if (selectedOption === null) {
      unansweredCount += 1
    } else if (isCorrect) {
      correctCount += 1
    } else {
      incorrectCount += 1
    }

    const subjBucket = subjectMap.get(question.subject) ?? {
      total: 0,
      correct: 0,
      unanswered: 0,
    }
    subjBucket.total += 1
    if (selectedOption === null) subjBucket.unanswered += 1
    if (isCorrect) subjBucket.correct += 1
    subjectMap.set(question.subject, subjBucket)

    const topicBucket = topicMap.get(question.topicId) ?? {
      topicTitle: question.topicTitle,
      subjectLabel: subjectLabelFor(question.subject),
      attempted: 0,
      correct: 0,
    }
    if (selectedOption !== null) {
      topicBucket.attempted += 1
      if (isCorrect) topicBucket.correct += 1
    }
    topicMap.set(question.topicId, topicBucket)

    return {
      id: question.id,
      index,
      subject: question.subject,
      subjectLabel: subjectLabelFor(question.subject),
      topicId: question.topicId,
      topicTitle: question.topicTitle,
      text: question.text,
      options: { ...question.options },
      ...(question.hasPassage && question.category && question.section
        ? { passage: { category: question.category, text: question.section } }
        : {}),
      selectedOption,
      correctOption: question.correctOption,
      isCorrect,
      explanation: question.explanation,
    }
  })

  const totalQuestions = attempt.questions.length
  const bySubject: SubjectScoreSummary[] = attempt.sections.map((section) => {
    const stats = subjectMap.get(section.subject) ?? {
      total: 0,
      correct: 0,
      unanswered: 0,
    }
    return {
      subject: section.subject,
      subjectLabel: subjectLabelFor(section.subject),
      total: stats.total,
      correct: stats.correct,
      unanswered: stats.unanswered,
      percentage: stats.total > 0 ? Math.round((stats.correct / stats.total) * 100) : 0,
    }
  })

  const byTopic: TopicGapSummary[] = Array.from(topicMap.entries())
    .map(([topicId, stats]) => ({
      topicId,
      topicTitle: stats.topicTitle,
      subjectLabel: stats.subjectLabel,
      attempted: stats.attempted,
      correct: stats.correct,
      percentage:
        stats.attempted > 0 ? Math.round((stats.correct / stats.attempted) * 100) : 0,
    }))
    .sort((a, b) => a.percentage - b.percentage || b.attempted - a.attempted)

  return {
    attemptId: attempt.attemptId,
    ownerId: attempt.ownerId,
    board: attempt.board,
    mode: attempt.mode,
    status: "submitted",
    contentLabel: contentLabelFor(attempt.board, attempt.mode),
    startedAtIso: new Date(attempt.startedAtMs).toISOString(),
    submittedAtIso: new Date(submittedAtMs).toISOString(),
    expiredAutoSubmit,
    alreadySubmitted,
    correctCount,
    incorrectCount,
    unansweredCount,
    totalQuestions,
    percentage: totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0,
    bySubject,
    byTopic,
    items,
  }
}

export class MockSittingEngine {
  private readonly quota: MockWeeklyQuotaStore
  private readonly attempts = new Map<string, StoredAttempt>()
  private readonly attemptsByIdempotency = new Map<string, string>()
  private sequence = 0

  constructor(weeklyLimit: number = FREE_WEEKLY_MOCK_LIMIT) {
    this.quota = new MockWeeklyQuotaStore(weeklyLimit)
  }

  private finalizeAttempt(
    attempt: StoredAttempt,
    nowMs: number,
    expiredAutoSubmit: boolean,
  ): SittingReviewResult {
    if (attempt.status === "submitted" && attempt.cachedReview) {
      return {
        ...attempt.cachedReview,
        alreadySubmitted: true,
      }
    }
    attempt.status = "submitted"
    attempt.submittedAtMs = nowMs
    attempt.expiredAutoSubmit = expiredAutoSubmit
    const review = buildReviewResult(attempt, nowMs, expiredAutoSubmit, false)
    attempt.cachedReview = review
    return review
  }

  startSitting(input: {
    learnerId: string
    profile: SavedLearnerProfile
    board: MockExamBoard
    selectedSavedNames: readonly string[]
    mode: SittingMode
    idempotencyKey: string
    isPro: boolean
    scenario?: AlocCatalogScenario
    nowMs?: number
    // Test hook to exercise admission rollback without touching fixtures.
    injectInvalidQuestion?: boolean
  }):
    | {
        ok: true
        reused: boolean
        quotaCharged: boolean
        attempt: ClientSittingView
        quota: MockQuotaStatus
      }
    | {
        ok: false
        status: 400 | 422 | 429
        code:
          | "not_eligible"
          | "board_not_ready"
          | "catalog_unavailable"
          | "selection_not_ready"
          | "weekly_limit_reached"
          | "admission_failed"
        message: string
        quotaCharged: false
        quota: MockQuotaStatus
      } {
    const nowMs = input.nowMs ?? Date.now()
    const scenario = input.scenario ?? "default"
    const idemLookupKey = `${input.learnerId}:${input.idempotencyKey}`

    // 1. Check idempotency BEFORE checking availability/quota so retries return the original sitting.
    const existingAttemptId = this.attemptsByIdempotency.get(idemLookupKey)
    if (existingAttemptId) {
      const existing = this.attempts.get(existingAttemptId)
      if (existing && existing.ownerId === input.learnerId) {
        return {
          ok: true,
          reused: true,
          quotaCharged: false,
          attempt: toClientSittingView(existing, nowMs),
          quota: this.quota.getStatus(input.learnerId, input.isPro, nowMs),
        }
      }
    }

    const currentQuota = this.quota.getStatus(input.learnerId, input.isPro, nowMs)

    // 2. Check learner eligibility (0 quota charged).
    const eligibility = resolveMockEligibility(input.profile)
    if (!eligibility.eligible || !eligibility.eligibleBoards.includes(input.board)) {
      return {
        ok: false,
        status: 400,
        code: "not_eligible",
        message: "This exam mock isn't enabled for your current class or selected exam boards.",
        quotaCharged: false,
        quota: currentQuota,
      }
    }

    if (input.board === "NECO") {
      return {
        ok: false,
        status: 400,
        code: "board_not_ready",
        message: "NECO full mocks aren't available yet. No mock attempt was used.",
        quotaCharged: false,
        quota: currentQuota,
      }
    }

    // 3. Check simulated catalog availability BEFORE reserving any weekly slot.
    const catalog = fetchSimulatedAlocCatalog({ scenario, nowMs })
    if (!catalog.ok) {
      return {
        ok: false,
        status: 422,
        code: "catalog_unavailable",
        message: `${catalog.message} Your saved subjects were not changed and no mock attempt was used.`,
        quotaCharged: false,
        quota: currentQuota,
      }
    }

    const boardSubjects = savedSubjectsForBoard(input.profile, input.board)
    const match = matchSavedSubjectsForBoard({
      board: input.board,
      savedSubjects: boardSubjects,
      catalog,
    })
    const evaluation = evaluateSittingSelection({
      match,
      selectedSavedNames: input.selectedSavedNames,
    })

    if (!evaluation.ready) {
      return {
        ok: false,
        status: 400,
        code: "selection_not_ready",
        message: `${evaluation.blockingReason} No mock attempt was used.`,
        quotaCharged: false,
        quota: currentQuota,
      }
    }

    // 4. Atomically reserve weekly slot.
    const reservation = this.quota.reserveSlot({
      learnerId: input.learnerId,
      idempotencyKey: input.idempotencyKey,
      isPro: input.isPro,
      nowMs,
    })
    if (!reservation.ok) {
      return {
        ok: false,
        status: 429,
        code: "weekly_limit_reached",
        message: reservation.message,
        quotaCharged: false,
        quota: reservation.status,
      }
    }

    // 5. Build fixture sitting & run strict admission validation. Roll back quota on failure.
    this.sequence += 1
    const attemptId = `mock-${nowMs}-${this.sequence}`
    const durationSeconds =
      input.mode === "quick_demo"
        ? QUICK_PREVIEW_SECONDS
        : input.board === "JAMB"
          ? JAMB_EXAM_SECONDS
          : WAEC_EXAM_SECONDS
    const expiresAtMs = nowMs + durationSeconds * 1_000
    const expiresAtIso = new Date(expiresAtMs).toISOString()

    const electives =
      input.board === "JAMB"
        ? evaluation.sections.filter((s) => !s.isCompulsory).map((s) => s.alocSlug)
        : undefined
    const waecSubject =
      input.board === "WAEC" ? evaluation.sections[0]?.alocSlug : undefined

    const built = buildFixtureSittingQuestions({
      board: input.board,
      electives,
      waecSubject,
      mode: input.mode,
      sessionId: attemptId,
    })

    const admittedQuestions = input.injectInvalidQuestion
      ? built.questions.map((q, idx) => (idx === 0 ? { ...q, options: { a: "Only" } } : q))
      : built.questions

    const sessionEnvelope = {
      data: {
        sessionId: attemptId,
        preset:
          input.mode === "quick_demo"
            ? QUICK_PREVIEW_PRESET
            : input.board === "JAMB"
              ? ALOC_JAMB_PRESET
              : WAEC_OBJECTIVE_PRESET,
        totalQuestions: built.questions.length,
        expiresAt: expiresAtIso,
      },
    }

    const admission =
      input.mode === "quick_demo"
        ? admitQuickPreviewSitting({
            board: input.board,
            sections: built.sections,
            session: sessionEnvelope,
            questions: { data: admittedQuestions },
            nowMs,
          })
        : input.board === "JAMB"
          ? admitAlocJambSitting({
              electives: electives ?? [],
              session: sessionEnvelope,
              questions: { data: admittedQuestions },
              nowMs,
            })
          : admitWaecObjectiveSitting({
              subject: waecSubject ?? "",
              session: sessionEnvelope,
              questions: { data: admittedQuestions },
              nowMs,
            })

    if (!admission.ok) {
      this.quota.releaseSlot({
        learnerId: input.learnerId,
        idempotencyKey: input.idempotencyKey,
        nowMs,
      })
      return {
        ok: false,
        status: 422,
        code: "admission_failed",
        message: "This mock paper failed our quality check before starting. No mock attempt was used.",
        quotaCharged: false,
        quota: this.quota.getStatus(input.learnerId, input.isPro, nowMs),
      }
    }

    const attempt: StoredAttempt = {
      attemptId,
      ownerId: input.learnerId,
      idempotencyKey: input.idempotencyKey,
      board: input.board,
      mode: input.mode,
      startedAtMs: nowMs,
      expiresAtMs,
      durationSeconds,
      sections: admission.sections,
      questions: built.questions,
      answers: {},
      status: "active",
      submittedAtMs: null,
      expiredAutoSubmit: false,
      cachedReview: null,
    }

    this.attempts.set(attemptId, attempt)
    this.attemptsByIdempotency.set(idemLookupKey, attemptId)

    return {
      ok: true,
      reused: false,
      quotaCharged: reservation.charged,
      attempt: toClientSittingView(attempt, nowMs),
      quota: reservation.status,
    }
  }

  getAttemptState(input: {
    learnerId: string
    attemptId: string
    isPro: boolean
    nowMs?: number
  }):
    | { ok: true; state: "active"; attempt: ClientSittingView; quota: MockQuotaStatus }
    | { ok: true; state: "submitted"; review: SittingReviewResult; quota: MockQuotaStatus }
    | { ok: false; status: 403 | 404; code: "forbidden" | "not_found"; message: string } {
    const nowMs = input.nowMs ?? Date.now()
    const attempt = this.attempts.get(input.attemptId)
    if (!attempt) {
      return {
        ok: false,
        status: 404,
        code: "not_found",
        message: "We couldn't find that mock sitting.",
      }
    }
    if (attempt.ownerId !== input.learnerId) {
      return {
        ok: false,
        status: 403,
        code: "forbidden",
        message: "You don't have access to that mock sitting.",
      }
    }

    const quota = this.quota.getStatus(input.learnerId, input.isPro, nowMs)
    if (attempt.status === "submitted") {
      return {
        ok: true,
        state: "submitted",
        review: this.finalizeAttempt(attempt, nowMs, attempt.expiredAutoSubmit),
        quota,
      }
    }

    if (nowMs >= attempt.expiresAtMs) {
      return {
        ok: true,
        state: "submitted",
        review: this.finalizeAttempt(attempt, nowMs, true),
        quota,
      }
    }

    return {
      ok: true,
      state: "active",
      attempt: toClientSittingView(attempt, nowMs),
      quota,
    }
  }

  saveAnswers(input: {
    learnerId: string
    attemptId: string
    answers: Record<string, unknown>
    nowMs?: number
  }):
    | {
        ok: true
        expired: false
        savedCount: number
        remainingSeconds: number
        savedAnswers: Readonly<Record<string, OptionKey>>
      }
    | {
        ok: true
        expired: true
        review: SittingReviewResult
      }
    | {
        ok: false
        status: 400 | 403 | 404
        code: "forbidden" | "not_found" | "invalid_answer" | "already_submitted"
        message: string
      } {
    const nowMs = input.nowMs ?? Date.now()
    const attempt = this.attempts.get(input.attemptId)
    if (!attempt) {
      return { ok: false, status: 404, code: "not_found", message: "Mock sitting not found." }
    }
    if (attempt.ownerId !== input.learnerId) {
      return {
        ok: false,
        status: 403,
        code: "forbidden",
        message: "You don't have access to that mock sitting.",
      }
    }
    if (attempt.status === "submitted") {
      return {
        ok: false,
        status: 400,
        code: "already_submitted",
        message: "This mock sitting has already been submitted.",
      }
    }
    if (nowMs >= attempt.expiresAtMs) {
      return {
        ok: true,
        expired: true,
        review: this.finalizeAttempt(attempt, nowMs, true),
      }
    }

    const questionIds = new Set(attempt.questions.map((q) => q.id))
    for (const [questionId, value] of Object.entries(input.answers)) {
      if (!questionIds.has(questionId) || typeof value !== "string" || !VALID_OPTIONS.has(value)) {
        return {
          ok: false,
          status: 400,
          code: "invalid_answer",
          message: "Answers must use valid question IDs and options A–D.",
        }
      }
      attempt.answers[questionId] = value as OptionKey
    }

    return {
      ok: true,
      expired: false,
      savedCount: Object.keys(attempt.answers).length,
      remainingSeconds: Math.max(0, Math.ceil((attempt.expiresAtMs - nowMs) / 1_000)),
      savedAnswers: { ...attempt.answers },
    }
  }

  submitSitting(input: {
    learnerId: string
    attemptId: string
    finalAnswers?: Record<string, unknown>
    nowMs?: number
  }):
    | { ok: true; review: SittingReviewResult }
    | { ok: false; status: 400 | 403 | 404; code: "forbidden" | "not_found" | "invalid_answer"; message: string } {
    const nowMs = input.nowMs ?? Date.now()
    const attempt = this.attempts.get(input.attemptId)
    if (!attempt) {
      return { ok: false, status: 404, code: "not_found", message: "Mock sitting not found." }
    }
    if (attempt.ownerId !== input.learnerId) {
      return {
        ok: false,
        status: 403,
        code: "forbidden",
        message: "You don't have access to that mock sitting.",
      }
    }
    if (attempt.status === "submitted") {
      return {
        ok: true,
        review: this.finalizeAttempt(attempt, nowMs, attempt.expiredAutoSubmit),
      }
    }

    if (input.finalAnswers && nowMs < attempt.expiresAtMs) {
      const questionIds = new Set(attempt.questions.map((q) => q.id))
      for (const [questionId, value] of Object.entries(input.finalAnswers)) {
        if (!questionIds.has(questionId) || typeof value !== "string" || !VALID_OPTIONS.has(value)) {
          return {
            ok: false,
            status: 400,
            code: "invalid_answer",
            message: "Answers must use valid question IDs and options A–D.",
          }
        }
        attempt.answers[questionId] = value as OptionKey
      }
    }

    const expired = nowMs >= attempt.expiresAtMs
    return {
      ok: true,
      review: this.finalizeAttempt(attempt, nowMs, expired),
    }
  }

  forceExpireAttempt(input: {
    learnerId: string
    attemptId: string
    nowMs?: number
  }):
    | { ok: true; review: SittingReviewResult }
    | { ok: false; status: 403 | 404; code: "forbidden" | "not_found"; message: string } {
    const nowMs = input.nowMs ?? Date.now()
    const attempt = this.attempts.get(input.attemptId)
    if (!attempt) {
      return { ok: false, status: 404, code: "not_found", message: "Mock sitting not found." }
    }
    if (attempt.ownerId !== input.learnerId) {
      return {
        ok: false,
        status: 403,
        code: "forbidden",
        message: "You don't have access to that mock sitting.",
      }
    }
    return {
      ok: true,
      review: this.finalizeAttempt(attempt, nowMs, true),
    }
  }

  getLearnerOverview(input: {
    learnerId: string
    isPro: boolean
    nowMs?: number
  }): {
    quota: MockQuotaStatus
    history: readonly LearnerAttemptSummary[]
  } {
    const nowMs = input.nowMs ?? Date.now()
    const quota = this.quota.getStatus(input.learnerId, input.isPro, nowMs)
    const history: LearnerAttemptSummary[] = []
    for (const attempt of this.attempts.values()) {
      if (attempt.ownerId !== input.learnerId) continue
      if (attempt.status === "active" && nowMs >= attempt.expiresAtMs) {
        this.finalizeAttempt(attempt, nowMs, true)
      }
      history.push({
        attemptId: attempt.attemptId,
        board: attempt.board,
        mode: attempt.mode,
        status: attempt.status,
        startedAtIso: new Date(attempt.startedAtMs).toISOString(),
        submittedAtIso:
          attempt.submittedAtMs !== null ? new Date(attempt.submittedAtMs).toISOString() : null,
        correctCount: attempt.cachedReview?.correctCount ?? null,
        totalQuestions: attempt.questions.length,
        percentage: attempt.cachedReview?.percentage ?? null,
      })
    }
    history.sort((a, b) => b.startedAtIso.localeCompare(a.startedAtIso))
    return { quota, history }
  }

  resetLearnerPreview(learnerId: string): void {
    this.quota.resetLearner(learnerId)
    for (const [attemptId, attempt] of this.attempts.entries()) {
      if (attempt.ownerId === learnerId) {
        this.attempts.delete(attemptId)
        this.attemptsByIdempotency.delete(`${learnerId}:${attempt.idempotencyKey}`)
      }
    }
  }
}

const GLOBAL_ENGINE_KEY = "__aerolearnPreviewMockSittingEngine__"

export function getPreviewMockSittingEngine(): MockSittingEngine {
  const g = globalThis as Record<string, unknown>
  if (!(g[GLOBAL_ENGINE_KEY] instanceof MockSittingEngine)) {
    g[GLOBAL_ENGINE_KEY] = new MockSittingEngine(FREE_WEEKLY_MOCK_LIMIT)
  }
  return g[GLOBAL_ENGINE_KEY] as MockSittingEngine
}
