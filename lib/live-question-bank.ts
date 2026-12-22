import type { AlocCatalogEntry, AlocCatalogFetchResult } from "./aloc-catalog-adapter"
import type { AdmittedSection } from "./mock-sitting-admission"
import {
  buildFixtureSittingQuestions,
  type FixtureMockQuestion,
  type OptionKey,
} from "./mock-sitting-fixtures"
import {
  mapSavedSubjectToAlocSlug,
  type AlocExamType,
  type MockExamBoard,
} from "./mock-subject-catalog"
import { shuffled } from "./questions"

const UNRENDERED_MEDIA_RE = /<(?:img|picture|svg|video|audio|iframe|table|math)\b|!\[[^\]]*\]\(/i
const OPTION_KEYS: readonly OptionKey[] = ["a", "b", "c", "d"]

function cleanHtmlToPlainText(raw: unknown, maxLen: number): string | null {
  if (typeof raw !== "string") return null
  if (UNRENDERED_MEDIA_RE.test(raw)) return null
  const text = raw
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/(?:p|div|li|tr)>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim()
  if (!text || text.length > maxLen) return null
  return text
}

function extractFourOptions(raw: unknown): Readonly<Record<OptionKey, string>> | null {
  if (!raw || typeof raw !== "object") return null

  const out: Partial<Record<OptionKey, string>> = {}
  if (Array.isArray(raw)) {
    for (let i = 0; i < raw.length; i += 1) {
      const entry = raw[i] as Record<string, unknown> | string | undefined
      if (typeof entry === "string") {
        const key = OPTION_KEYS[i]
        const text = cleanHtmlToPlainText(entry, 4_000)
        if (key && text) out[key] = text
      } else if (entry && typeof entry === "object") {
        const rawKey = String(entry.id ?? entry.letter ?? OPTION_KEYS[i] ?? "")
          .trim()
          .toLowerCase() as OptionKey
        const text = cleanHtmlToPlainText(entry.text ?? entry.label ?? entry.value, 4_000)
        if (OPTION_KEYS.includes(rawKey) && text) out[rawKey] = text
      }
    }
  } else {
    const map = raw as Record<string, unknown>
    for (const key of OPTION_KEYS) {
      const val = map[key] ?? map[key.toUpperCase()]
      const text = cleanHtmlToPlainText(val, 4_000)
      if (text) out[key] = text
    }
  }

  if (OPTION_KEYS.every((k) => typeof out[k] === "string" && out[k]!.length > 0)) {
    return out as Readonly<Record<OptionKey, string>>
  }
  return null
}

function normalizeAnswerKey(raw: unknown): OptionKey | null {
  if (typeof raw !== "string") return null
  const key = raw.trim().toLowerCase() as OptionKey
  return OPTION_KEYS.includes(key) ? key : null
}

function normalizeYear(raw: unknown, maxYear: number): number | null {
  const num = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN
  if (Number.isInteger(num) && num >= 1970 && num <= maxYear) return num
  return null
}

function examBoardToAlocType(board: MockExamBoard): AlocExamType {
  if (board === "JAMB") return "jamb"
  if (board === "WAEC") return "waec"
  return "neco"
}

export interface RawBankQuestionRow {
  readonly id: string
  readonly data: Record<string, unknown>
}

/**
 * Converts a raw `public.practice_questions` row into an admission-safe
 * `FixtureMockQuestion` (with `contentIdentity: "live_bank"`), or returns null
 * if the row has missing options, invalid answer key, or unrendered diagrams.
 */
export function normalizeBankRowToMockQuestion(input: {
  row: RawBankQuestionRow
  expectedExamType: "jamb" | "waec"
  maxYear?: number
}): FixtureMockQuestion | null {
  const { row, expectedExamType } = input
  const maxYear = input.maxYear ?? new Date().getUTCFullYear()
  const data = row.data
  if (!data || typeof data !== "object") return null

  const mapped = mapSavedSubjectToAlocSlug(String(data.subject ?? ""))
  if (mapped.kind !== "mapped") return null

  const text = cleanHtmlToPlainText(data.question ?? data.text, 12_000)
  if (!text) return null

  const options = extractFourOptions(data.options)
  if (!options) return null

  const correctOption = normalizeAnswerKey(data.correctAnswer ?? data.correctOption ?? data.answer)
  if (!correctOption) return null

  const year = normalizeYear(data.year ?? data.examYear, maxYear) ?? Math.min(2024, maxYear)
  const rawTopic = cleanHtmlToPlainText(data.topic, 120)
  const topicTitle = rawTopic ?? "Exam Practice"
  const topicId = `${mapped.slug}-${topicTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "general"}`
  const explanation =
    cleanHtmlToPlainText(data.explanation ?? data.solution, 4_000) ??
    `The correct answer is option ${correctOption.toUpperCase()}. Review this ${mapped.canonicalLabel} topic in Curriculum.`

  return {
    id: `bank-${row.id}`.slice(0, 190),
    examType: expectedExamType,
    subject: mapped.slug,
    year,
    topicId,
    topicTitle,
    text,
    options,
    correctOption,
    explanation,
    provenance: { contentSource: "historical", reviewStatus: "approved" },
    contentIdentity: "live_bank",
  }
}

/**
 * Builds an `AlocCatalogFetchResult` directly from live `practice_questions` rows
 * so `/api/mock-exams/availability` and the Year Picker Overlay reflect the real
 * imported question counts and available years per subject.
 */
export function buildLiveBankCatalogResult(input: {
  rows: readonly RawBankQuestionRow[]
  board: MockExamBoard
  nowMs?: number
}): Extract<AlocCatalogFetchResult, { ok: true }> {
  const nowMs = input.nowMs ?? Date.now()
  const fetchedAt = new Date(nowMs).toISOString()
  const maxYear = new Date(nowMs).getUTCFullYear()
  const examType = examBoardToAlocType(input.board)
  const normalizedExam: "jamb" | "waec" = input.board === "JAMB" ? "jamb" : "waec"

  const buckets = new Map<string, { count: number; years: Set<number> }>()

  for (const row of input.rows) {
    const rawExam = String(row.data?.exam ?? "").trim().toUpperCase()
    if (rawExam !== input.board) continue
    const normalized = normalizeBankRowToMockQuestion({
      row,
      expectedExamType: normalizedExam,
      maxYear,
    })
    if (!normalized) continue
    const bucket = buckets.get(normalized.subject) ?? { count: 0, years: new Set<number>() }
    bucket.count += 1
    bucket.years.add(normalized.year)
    buckets.set(normalized.subject, bucket)
  }

  const entries: AlocCatalogEntry[] = Array.from(buckets.entries()).map(([subjectSlug, bucket]) =>
    Object.freeze({
      subjectSlug,
      examType,
      questionCount: bucket.count,
      yearsAvailable: Object.freeze([...bucket.years].sort((a, b) => a - b)),
      updatedAt: fetchedAt,
    }),
  )

  return {
    ok: true,
    source: "live_bank",
    scenario: "default",
    fetchedAt,
    cacheTtlSeconds: 60,
    entries,
    providerCreditsUsed: 0,
    fromCache: false,
  }
}

/**
 * Assembles a timed mock sitting from live Supabase `practice_questions` rows,
 * prioritizing each subject's chosen year (with Fisher–Yates shuffle) and topping up
 * cleanly from other years of the same subject (or verified fixtures only when the
 * database doesn't yet have enough questions for that subject) so sittings never crash.
 */
export function assembleSittingQuestionsWithLiveBank(input: {
  board: "JAMB" | "WAEC"
  electives?: readonly string[]
  waecSubject?: string
  mode: "full" | "quick_demo"
  sessionId: string
  subjectYears?: Readonly<Record<string, number | "mixed">>
  liveQuestions: readonly FixtureMockQuestion[]
}): {
  sections: AdmittedSection[]
  questions: FixtureMockQuestion[]
  contentIdentity: "live_bank" | "synthetic_fixture"
  liveQuestionCount: number
} {
  const fallback = buildFixtureSittingQuestions({
    board: input.board,
    electives: input.electives,
    waecSubject: input.waecSubject,
    mode: input.mode,
    sessionId: input.sessionId,
    subjectYears: input.subjectYears,
  })

  if (input.liveQuestions.length === 0) {
    return {
      ...fallback,
      contentIdentity: "synthetic_fixture",
      liveQuestionCount: 0,
    }
  }

  const questions: FixtureMockQuestion[] = []
  let liveQuestionCount = 0
  const usedIds = new Set<string>()

  for (const section of fallback.sections) {
    const selectedYear = input.subjectYears?.[section.subject]
    const fixedYear =
      typeof selectedYear === "number" && Number.isInteger(selectedYear) ? selectedYear : null

    const subjectPool = input.liveQuestions.filter(
      (q) => q.subject === section.subject && !usedIds.has(q.id),
    )

    const picked: FixtureMockQuestion[] = []
    if (fixedYear !== null) {
      const exactYear = shuffled(subjectPool.filter((q) => q.year === fixedYear))
      for (const q of exactYear) {
        if (picked.length >= section.count) break
        picked.push(q)
        usedIds.add(q.id)
      }
      if (picked.length < section.count) {
        const otherYears = shuffled(subjectPool.filter((q) => q.year !== fixedYear))
        for (const q of otherYears) {
          if (picked.length >= section.count) break
          picked.push(q)
          usedIds.add(q.id)
        }
      }
    } else {
      for (const q of shuffled(subjectPool)) {
        if (picked.length >= section.count) break
        picked.push(q)
        usedIds.add(q.id)
      }
    }

    liveQuestionCount += picked.length

    if (picked.length < section.count) {
      const fallbackSlice = fallback.questions.slice(section.startIndex, section.endIndexExclusive)
      for (const fq of fallbackSlice) {
        if (picked.length >= section.count) break
        if (!usedIds.has(fq.id)) {
          picked.push(fq)
          usedIds.add(fq.id)
        }
      }
    }

    questions.push(...picked)
  }

  return {
    sections: fallback.sections,
    questions,
    contentIdentity: liveQuestionCount > 0 ? "live_bank" : "synthetic_fixture",
    liveQuestionCount,
  }
}
