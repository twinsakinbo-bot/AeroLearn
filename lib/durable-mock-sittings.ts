import { fetchSimulatedAlocCatalog, type AlocCatalogFetchResult } from "./aloc-catalog-adapter"
import { normalizeLearnerProfile } from "./learner-profile"
import { assembleSittingQuestionsWithLiveBank } from "./live-question-bank"
import { FREE_WEEKLY_MOCK_LIMIT, getWatWeekWindow, type MockQuotaStatus } from "./mock-quota"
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
import type {
  ClientSittingQuestion,
  ClientSittingView,
  LearnerAttemptSummary,
  ReviewQuestionItem,
  SittingMode,
  SittingReviewResult,
  SubjectScoreSummary,
  TopicGapSummary,
} from "./mock-sitting-engine"
import {
  type FixtureMockQuestion,
  type OptionKey,
} from "./mock-sitting-fixtures"
import { ALOC_SUBJECT_LABELS, type MockExamBoard } from "./mock-subject-catalog"
import {
  evaluateSittingSelection,
  isMockPickerPreviewEnabled,
  matchSavedSubjectsForBoard,
  resolveMockEligibility,
  savedSubjectsForBoard,
  type SavedLearnerProfile,
} from "./mock-subject-matcher"
import { isProUser } from "./plan-access"

export interface StoredDurableSitting {
  readonly id: string
  readonly userId: string
  readonly idempotencyKey: string
  readonly board: "JAMB" | "WAEC"
  readonly mode: SittingMode
  readonly status: "active" | "submitted"
  readonly contentIdentity: string
  readonly weekKey: string
  readonly quotaCharged: boolean
  readonly startedAtIso: string
  readonly expiresAtIso: string
  readonly submittedAtIso: string | null
  readonly expiredAutoSubmit: boolean
  readonly sections: readonly AdmittedSection[]
  readonly questions: readonly FixtureMockQuestion[]
  readonly answers: Readonly<Record<string, OptionKey>>
  readonly review: SittingReviewResult | null
}

export interface DurableMockRepository {
  getUserProfile(uid: string): Promise<Record<string, unknown> | null>
  getLiveCatalog?(input: { board: MockExamBoard; nowMs: number }): Promise<AlocCatalogFetchResult | null>
  listBankQuestions?(input: {
    board: "JAMB" | "WAEC"
    subjects: readonly string[]
    nowMs: number
  }): Promise<FixtureMockQuestion[]>
  listUserSittings(uid: string, limit: number): Promise<StoredDurableSitting[]>
  getSittingById(attemptId: string): Promise<StoredDurableSitting | null>
  countChargedInWeek(uid: string, weekKey: string): Promise<number>
  startSittingAtomic(input: {
    id: string
    userId: string
    idempotencyKey: string
    board: "JAMB" | "WAEC"
    mode: SittingMode
    contentIdentity: string
    weekKey: string
    isPro: boolean
    weeklyLimit: number
    startedAtIso: string
    expiresAtIso: string
    sections: readonly AdmittedSection[]
    questions: readonly FixtureMockQuestion[]
  }): Promise<{
    outcome: "created" | "reused" | "active_exists" | "weekly_limit_reached"
    attemptId: string | null
    usedCount: number
  }>
  saveAnswersAtomic(input: {
    attemptId: string
    userId: string
    answers: Record<string, OptionKey>
    nowIso: string
  }): Promise<{
    outcome: "saved" | "not_found" | "forbidden" | "already_submitted" | "expired"
    answers: Record<string, OptionKey>
    expiresAtIso: string | null
  }>
  finalizeSittingAtomic(input: {
    attemptId: string
    userId: string
    review: SittingReviewResult
    correctCount: number
    totalQuestions: number
    xpGain: number
    coinsGain: number
    subjects: string[]
    board: "JAMB" | "WAEC"
    expiredAutoSubmit: boolean
    nowIso: string
  }): Promise<{
    outcome: "ok" | "not_found" | "forbidden"
    alreadySubmitted: boolean
    review: SittingReviewResult | null
  }>
}

const VALID_OPTIONS = new Set<string>(["a", "b", "c", "d"])

/**
 * Staged durable mock sittings stay off in Vercel Production unless explicitly
 * toggled on with `AEROLEARN_STAGED_MOCK_SITTING=1`.
 */
export function isStagedMockSittingEnabled(
  env: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  if (env.AEROLEARN_STAGED_MOCK_SITTING === "0") return false
  if (env.AEROLEARN_STAGED_MOCK_SITTING === "1") return true
  return isMockPickerPreviewEnabled(env as NodeJS.ProcessEnv)
}

function subjectLabelFor(slug: string): string {
  return ALOC_SUBJECT_LABELS[slug] ?? slug.charAt(0).toUpperCase() + slug.slice(1)
}

function contentLabelFor(board: "JAMB" | "WAEC", mode: SittingMode): string {
  return mode === "quick_demo"
    ? `${board} Quick Practice`
    : `${board} Timed Mock`
}

function toSavedProfile(raw: Record<string, unknown> | null): SavedLearnerProfile {
  const normalized = normalizeLearnerProfile(raw ?? undefined)
  return {
    learningMode: normalized.learningMode,
    classLevel: normalized.classLevel,
    examType: normalized.examType,
    examBoards: normalized.examBoards,
    hasExplicitExamBoards: normalized.hasExplicitExamBoards,
    juniorExitPrep: normalized.juniorExitPrep,
    subjects: normalized.subjects,
    subjectsByBoard: normalized.subjectsByBoard,
  }
}

export function buildQuotaStatus(input: {
  used: number
  isPro: boolean
  nowMs: number
  limit?: number
}): MockQuotaStatus {
  const limit = input.limit ?? FREE_WEEKLY_MOCK_LIMIT
  const window = getWatWeekWindow(input.nowMs)
  return {
    limit,
    used: input.used,
    remaining: input.isPro ? limit : Math.max(0, limit - input.used),
    isPro: input.isPro,
    weekKey: window.weekKey,
    resetsAtIso: window.resetsAtIso,
    resetsLabel: window.resetsLabel,
  }
}

function sectionSelectedYear(
  questions: readonly FixtureMockQuestion[],
  startIndex: number,
  endIndexExclusive: number,
): number | "mixed" {
  const slice = questions.slice(startIndex, endIndexExclusive)
  if (slice.length === 0) return "mixed"
  const firstYear = slice[0].year
  if (!Number.isInteger(firstYear)) return "mixed"
  return slice.every((q) => q.year === firstYear) ? firstYear : "mixed"
}

/**
 * Projects a stored active sitting to the client payload.
 * Explicitly strips `correctOption` and `explanation` so answer keys never leak.
 */
export function toActiveClientView(row: StoredDurableSitting, nowMs: number): ClientSittingView {
  const startedMs = Date.parse(row.startedAtIso)
  const expiresMs = Date.parse(row.expiresAtIso)
  const durationSeconds = Math.max(1, Math.round((expiresMs - startedMs) / 1_000))
  const remainingSeconds = Math.max(0, Math.ceil((expiresMs - nowMs) / 1_000))

  const questions: ClientSittingQuestion[] = row.questions.map((item, index) => ({
    id: item.id,
    index,
    subject: item.subject,
    subjectLabel: subjectLabelFor(item.subject),
    year: item.year,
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

  const savedAnswers = { ...row.answers }
  return {
    attemptId: row.id,
    ownerId: row.userId,
    board: row.board,
    mode: row.mode,
    status: "active",
    contentLabel: contentLabelFor(row.board, row.mode),
    startedAtIso: row.startedAtIso,
    expiresAtIso: row.expiresAtIso,
    durationSeconds,
    remainingSeconds,
    sections: row.sections.map((section) => ({
      ...section,
      label: subjectLabelFor(section.subject),
      selectedYear: sectionSelectedYear(row.questions, section.startIndex, section.endIndexExclusive),
    })),
    questions,
    savedAnswers,
    savedCount: Object.keys(savedAnswers).length,
  }
}

export function computeSittingReview(
  row: StoredDurableSitting,
  submittedAtMs: number,
  expiredAutoSubmit: boolean,
  alreadySubmitted: boolean,
): SittingReviewResult {
  let correctCount = 0
  let incorrectCount = 0
  let unansweredCount = 0

  const subjectMap = new Map<string, { total: number; correct: number; unanswered: number }>()
  const topicMap = new Map<
    string,
    { topicTitle: string; subjectLabel: string; attempted: number; correct: number }
  >()

  const items: ReviewQuestionItem[] = row.questions.map((question, index) => {
    const selectedOption = row.answers[question.id] ?? null
    const isCorrect = selectedOption === question.correctOption
    if (selectedOption === null) unansweredCount += 1
    else if (isCorrect) correctCount += 1
    else incorrectCount += 1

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
      year: question.year,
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

  const totalQuestions = row.questions.length
  const bySubject: SubjectScoreSummary[] = row.sections.map((section) => {
    const stats = subjectMap.get(section.subject) ?? { total: 0, correct: 0, unanswered: 0 }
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
      percentage: stats.attempted > 0 ? Math.round((stats.correct / stats.attempted) * 100) : 0,
    }))
    .sort((a, b) => a.percentage - b.percentage || b.attempted - a.attempted)

  return {
    attemptId: row.id,
    ownerId: row.userId,
    board: row.board,
    mode: row.mode,
    status: "submitted",
    contentLabel: contentLabelFor(row.board, row.mode),
    startedAtIso: row.startedAtIso,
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

async function finalizeRow(
  repo: DurableMockRepository,
  row: StoredDurableSitting,
  nowMs: number,
  expiredAutoSubmit: boolean,
): Promise<{ ok: true; review: SittingReviewResult } | { ok: false; status: 403 | 404; code: string; error: string }> {
  if (row.status === "submitted" && row.review) {
    return {
      ok: true,
      review: { ...row.review, alreadySubmitted: true },
    }
  }
  const computed = computeSittingReview(row, nowMs, expiredAutoSubmit, false)
  const subjects = row.sections.map((section) => subjectLabelFor(section.subject))
  const finalized = await repo.finalizeSittingAtomic({
    attemptId: row.id,
    userId: row.userId,
    review: computed,
    correctCount: computed.correctCount,
    totalQuestions: computed.totalQuestions,
    xpGain: computed.correctCount * 5,
    coinsGain: computed.correctCount * 2,
    subjects,
    board: row.board,
    expiredAutoSubmit,
    nowIso: new Date(nowMs).toISOString(),
  })
  if (finalized.outcome === "forbidden") {
    return { ok: false, status: 403, code: "forbidden", error: "You don't have access to that mock sitting." }
  }
  if (finalized.outcome === "not_found" || !finalized.review) {
    return { ok: false, status: 404, code: "not_found", error: "Mock sitting not found." }
  }
  return {
    ok: true,
    review: { ...finalized.review, alreadySubmitted: finalized.alreadySubmitted },
  }
}

function toSummary(row: StoredDurableSitting, reviewOverride?: SittingReviewResult | null): LearnerAttemptSummary {
  const rev = reviewOverride ?? row.review
  const status = rev ? "submitted" : row.status
  return {
    attemptId: row.id,
    board: row.board,
    mode: row.mode,
    status,
    startedAtIso: row.startedAtIso,
    submittedAtIso: rev?.submittedAtIso ?? row.submittedAtIso,
    correctCount: rev?.correctCount ?? null,
    totalQuestions: row.questions.length,
    percentage: rev?.percentage ?? null,
  }
}

export async function getDurableMockOverview(input: {
  repo: DurableMockRepository
  uid: string
  attemptId?: string | null
  nowMs?: number
}): Promise<
  | {
      ok: true
      quota: MockQuotaStatus
      activeAttempt: ClientSittingView | null
      requestedReview: SittingReviewResult | null
      history: readonly LearnerAttemptSummary[]
    }
  | { ok: false; status: 403 | 404; code: string; error: string }
> {
  const nowMs = input.nowMs ?? Date.now()
  const profileRaw = await input.repo.getUserProfile(input.uid)
  const isPro = isProUser(profileRaw)
  const window = getWatWeekWindow(nowMs)
  const [used, rows] = await Promise.all([
    input.repo.countChargedInWeek(input.uid, window.weekKey),
    input.repo.listUserSittings(input.uid, 12),
  ])

  let activeAttempt: ClientSittingView | null = null
  const finalizedById = new Map<string, SittingReviewResult>()

  for (const row of rows) {
    if (row.status === "active") {
      if (nowMs >= Date.parse(row.expiresAtIso)) {
        const fin = await finalizeRow(input.repo, row, nowMs, true)
        if (fin.ok) finalizedById.set(row.id, fin.review)
      } else if (!activeAttempt) {
        activeAttempt = toActiveClientView(row, nowMs)
      }
    }
  }

  let requestedReview: SittingReviewResult | null = null
  if (input.attemptId) {
    const target = await input.repo.getSittingById(input.attemptId)
    if (!target) {
      return { ok: false, status: 404, code: "not_found", error: "We couldn't find that mock sitting." }
    }
    if (target.userId !== input.uid) {
      return { ok: false, status: 403, code: "forbidden", error: "You don't have access to that mock sitting." }
    }
    if (target.status === "submitted" && target.review) {
      requestedReview = { ...target.review, alreadySubmitted: true }
    } else if (finalizedById.has(target.id)) {
      requestedReview = finalizedById.get(target.id)!
    } else if (nowMs >= Date.parse(target.expiresAtIso)) {
      const fin = await finalizeRow(input.repo, target, nowMs, true)
      if (fin.ok) requestedReview = fin.review
    } else {
      activeAttempt = toActiveClientView(target, nowMs)
    }
  }

  const history = rows.map((row) => toSummary(row, finalizedById.get(row.id)))
  return {
    ok: true,
    quota: buildQuotaStatus({ used, isPro, nowMs }),
    activeAttempt,
    requestedReview,
    history,
  }
}

export async function startDurableMockSitting(input: {
  repo: DurableMockRepository
  uid: string
  board: MockExamBoard
  selectedSavedNames: readonly string[]
  subjectYears?: Readonly<Record<string, number | "mixed">>
  mode: SittingMode
  idempotencyKey: string
  nowMs?: number
}): Promise<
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
      code: string
      error: string
      quotaCharged: false
      quota: MockQuotaStatus
    }
> {
  const nowMs = input.nowMs ?? Date.now()
  const profileRaw = await input.repo.getUserProfile(input.uid)
  const isPro = isProUser(profileRaw)
  const profile = toSavedProfile(profileRaw)
  const window = getWatWeekWindow(nowMs)
  const currentUsed = await input.repo.countChargedInWeek(input.uid, window.weekKey)
  const currentQuota = buildQuotaStatus({ used: currentUsed, isPro, nowMs })

  // 1. Validate eligibility against saved learner profile (0 quota charged).
  const eligibility = resolveMockEligibility(profile)
  if (!eligibility.eligible || !eligibility.eligibleBoards.includes(input.board)) {
    return {
      ok: false,
      status: 400,
      code: "not_eligible",
      error: "This exam mock isn't enabled for your current class or selected exam boards.",
      quotaCharged: false,
      quota: currentQuota,
    }
  }

  if (input.board === "NECO") {
    return {
      ok: false,
      status: 400,
      code: "board_not_ready",
      error: "NECO full mocks aren't available yet. No mock attempt was used.",
      quotaCharged: false,
      quota: currentQuota,
    }
  }

  // 2. Match saved subjects against live bank catalog (falling back to simulated metadata when empty).
  const liveCatalog = input.repo.getLiveCatalog
    ? await input.repo.getLiveCatalog({ board: input.board, nowMs }).catch(() => null)
    : null
  const catalog = liveCatalog ?? fetchSimulatedAlocCatalog({ scenario: "default", nowMs })
  if (!catalog.ok) {
    return {
      ok: false,
      status: 422,
      code: "catalog_unavailable",
      error: `${catalog.message} Your saved subjects were not changed and no mock attempt was used.`,
      quotaCharged: false,
      quota: currentQuota,
    }
  }

  const boardSubjects = savedSubjectsForBoard(profile, input.board)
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
      error: `${evaluation.blockingReason} No mock attempt was used.`,
      quotaCharged: false,
      quota: currentQuota,
    }
  }

  // 3. Assemble sitting from live Supabase practice_questions (with safe fallback) & run admission BEFORE touching quota.
  const attemptId = `sit-${nowMs.toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  const durationSeconds =
    input.mode === "quick_demo"
      ? QUICK_PREVIEW_SECONDS
      : input.board === "JAMB"
        ? JAMB_EXAM_SECONDS
        : WAEC_EXAM_SECONDS
  const startedAtIso = new Date(nowMs).toISOString()
  const expiresAtIso = new Date(nowMs + durationSeconds * 1_000).toISOString()

  const electives =
    input.board === "JAMB"
      ? evaluation.sections.filter((s) => !s.isCompulsory).map((s) => s.alocSlug)
      : undefined
  const waecSubject =
    input.board === "WAEC" ? evaluation.sections[0]?.alocSlug : undefined
  const requestedSlugs =
    input.board === "JAMB" ? ["english", ...(electives ?? [])] : [waecSubject ?? "english"]

  const liveQuestions = input.repo.listBankQuestions
    ? await input.repo
        .listBankQuestions({ board: input.board, subjects: requestedSlugs, nowMs })
        .catch(() => [])
    : []

  const built = assembleSittingQuestionsWithLiveBank({
    board: input.board,
    electives,
    waecSubject,
    mode: input.mode,
    sessionId: attemptId,
    subjectYears: input.subjectYears,
    liveQuestions,
  })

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
          questions: { data: built.questions },
          nowMs,
        })
      : input.board === "JAMB"
        ? admitAlocJambSitting({
            electives: electives ?? [],
            session: sessionEnvelope,
            questions: { data: built.questions },
            nowMs,
          })
        : admitWaecObjectiveSitting({
            subject: waecSubject ?? "",
            session: sessionEnvelope,
            questions: { data: built.questions },
            nowMs,
          })

  if (!admission.ok) {
    return {
      ok: false,
      status: 422,
      code: "admission_failed",
      error: "This mock paper failed our quality check before starting. No mock attempt was used.",
      quotaCharged: false,
      quota: currentQuota,
    }
  }

  // 4. Atomically reserve weekly slot & insert sitting in Postgres.
  const started = await input.repo.startSittingAtomic({
    id: attemptId,
    userId: input.uid,
    idempotencyKey: input.idempotencyKey,
    board: input.board,
    mode: input.mode,
    contentIdentity: built.contentIdentity,
    weekKey: window.weekKey,
    isPro,
    weeklyLimit: FREE_WEEKLY_MOCK_LIMIT,
    startedAtIso,
    expiresAtIso,
    sections: admission.sections,
    questions: built.questions,
  })

  const nextQuota = buildQuotaStatus({ used: started.usedCount, isPro, nowMs })
  if (started.outcome === "weekly_limit_reached" || !started.attemptId) {
    return {
      ok: false,
      status: 429,
      code: "weekly_limit_reached",
      error: `You've used all ${FREE_WEEKLY_MOCK_LIMIT} free timed mocks for this week. ${window.resetsLabel}.`,
      quotaCharged: false,
      quota: nextQuota,
    }
  }

  const persisted = await input.repo.getSittingById(started.attemptId)
  if (!persisted) {
    return {
      ok: false,
      status: 422,
      code: "load_failed",
      error: "Could not load your started mock sitting. Please try again.",
      quotaCharged: false,
      quota: nextQuota,
    }
  }

  return {
    ok: true,
    reused: started.outcome !== "created",
    quotaCharged: started.outcome === "created" && !isPro,
    attempt: toActiveClientView(persisted, nowMs),
    quota: nextQuota,
  }
}

export async function saveDurableMockAnswers(input: {
  repo: DurableMockRepository
  uid: string
  attemptId: string
  answers: Record<string, unknown>
  nowMs?: number
}): Promise<
  | {
      ok: true
      expired: false
      savedAnswers: Readonly<Record<string, OptionKey>>
      savedCount: number
      remainingSeconds: number
    }
  | { ok: true; expired: true; review: SittingReviewResult }
  | { ok: false; status: 400 | 403 | 404; code: string; error: string }
> {
  const nowMs = input.nowMs ?? Date.now()
  const row = await input.repo.getSittingById(input.attemptId)
  if (!row) {
    return { ok: false, status: 404, code: "not_found", error: "Mock sitting not found." }
  }
  if (row.userId !== input.uid) {
    return { ok: false, status: 403, code: "forbidden", error: "You don't have access to that mock sitting." }
  }

  const questionIds = new Set(row.questions.map((q) => q.id))
  const cleanAnswers: Record<string, OptionKey> = {}
  for (const [qid, val] of Object.entries(input.answers)) {
    if (!questionIds.has(qid) || typeof val !== "string" || !VALID_OPTIONS.has(val)) {
      return {
        ok: false,
        status: 400,
        code: "invalid_answer",
        error: "Answers must use valid question IDs and options A–D.",
      }
    }
    cleanAnswers[qid] = val as OptionKey
  }

  const saved = await input.repo.saveAnswersAtomic({
    attemptId: input.attemptId,
    userId: input.uid,
    answers: cleanAnswers,
    nowIso: new Date(nowMs).toISOString(),
  })

  if (saved.outcome === "not_found") {
    return { ok: false, status: 404, code: "not_found", error: "Mock sitting not found." }
  }
  if (saved.outcome === "forbidden") {
    return { ok: false, status: 403, code: "forbidden", error: "You don't have access to that mock sitting." }
  }
  if (saved.outcome === "already_submitted") {
    return { ok: false, status: 400, code: "already_submitted", error: "This mock sitting has already been submitted." }
  }
  if (saved.outcome === "expired") {
    const fin = await finalizeRow(input.repo, row, nowMs, true)
    if (!fin.ok) return fin
    return { ok: true, expired: true, review: fin.review }
  }

  const expiresMs = saved.expiresAtIso ? Date.parse(saved.expiresAtIso) : Date.parse(row.expiresAtIso)
  return {
    ok: true,
    expired: false,
    savedAnswers: saved.answers,
    savedCount: Object.keys(saved.answers).length,
    remainingSeconds: Math.max(0, Math.ceil((expiresMs - nowMs) / 1_000)),
  }
}

export async function submitDurableMockSitting(input: {
  repo: DurableMockRepository
  uid: string
  attemptId: string
  finalAnswers?: Record<string, unknown>
  nowMs?: number
}): Promise<
  | { ok: true; review: SittingReviewResult; quota: MockQuotaStatus }
  | { ok: false; status: 400 | 403 | 404; code: string; error: string }
> {
  const nowMs = input.nowMs ?? Date.now()
  let row = await input.repo.getSittingById(input.attemptId)
  if (!row) {
    return { ok: false, status: 404, code: "not_found", error: "Mock sitting not found." }
  }
  if (row.userId !== input.uid) {
    return { ok: false, status: 403, code: "forbidden", error: "You don't have access to that mock sitting." }
  }

  const profileRaw = await input.repo.getUserProfile(input.uid)
  const isPro = isProUser(profileRaw)
  const window = getWatWeekWindow(nowMs)

  if (row.status === "submitted" && row.review) {
    const used = await input.repo.countChargedInWeek(input.uid, window.weekKey)
    return {
      ok: true,
      review: { ...row.review, alreadySubmitted: true },
      quota: buildQuotaStatus({ used, isPro, nowMs }),
    }
  }

  if (input.finalAnswers && Object.keys(input.finalAnswers).length > 0 && nowMs < Date.parse(row.expiresAtIso)) {
    const saveRes = await saveDurableMockAnswers({
      repo: input.repo,
      uid: input.uid,
      attemptId: input.attemptId,
      answers: input.finalAnswers,
      nowMs,
    })
    if (!saveRes.ok) return saveRes
    if (saveRes.expired) {
      const used = await input.repo.countChargedInWeek(input.uid, window.weekKey)
      return {
        ok: true,
        review: saveRes.review,
        quota: buildQuotaStatus({ used, isPro, nowMs }),
      }
    }
    row = (await input.repo.getSittingById(input.attemptId)) ?? {
      ...row,
      answers: saveRes.savedAnswers,
    }
  }

  const expired = nowMs >= Date.parse(row.expiresAtIso)
  const fin = await finalizeRow(input.repo, row, nowMs, expired)
  if (!fin.ok) return fin

  const used = await input.repo.countChargedInWeek(input.uid, window.weekKey)
  return {
    ok: true,
    review: fin.review,
    quota: buildQuotaStatus({ used, isPro, nowMs }),
  }
}
