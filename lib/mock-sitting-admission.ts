// Offline sitting admission contracts for timed mocks.
// Zero network transport, zero persistence, zero answer-key disclosure.
// Ports PR #17's JAMB 180-question validator and extends it for WAEC 50-Q and quick preview demos.

export const ALOC_JAMB_PRESET = "jamb_utme_180"
export const WAEC_OBJECTIVE_PRESET = "waec_standard_50"
export const QUICK_PREVIEW_PRESET = "preview_quick_8"

export const JAMB_EXAM_SECONDS = 7_200
export const WAEC_EXAM_SECONDS = 3_600
export const QUICK_PREVIEW_SECONDS = 300

const OPTIONS = ["a", "b", "c", "d"] as const
const ENGLISH = "english"
const SLUG_RE = /^[a-z][a-z0-9_-]{0,49}$/

export type AdmissionFailure =
  | "bad-subject-selection"
  | "bad-session"
  | "insufficient-session-time"
  | "bad-total"
  | "bad-question"
  | "wrong-subject-section"
  | "unverified-provenance"
  | "duplicate-question"
  | "unsupported-options"
  | "unsupported-media"
  | "incomplete-passage"

export type AdmittedSection = {
  subject: string
  count: number
  startIndex: number
  endIndexExclusive: number
}

export type SittingAdmissionResult =
  | { ok: false; reason: AdmissionFailure }
  | {
      ok: true
      assessmentSeconds: number
      sections: AdmittedSection[]
    }

const fail = (reason: AdmissionFailure): SittingAdmissionResult => ({ ok: false, reason })

const record = (value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null

const plain = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.length <= max

const containsUnrenderedMedia = (value: string) =>
  /<(?:img|picture|svg|video|audio|iframe|table|math)\b|!\[[^\]]*\]\(/i.test(value)

function validateOrderedQuestions(input: {
  questions: readonly unknown[]
  sections: readonly AdmittedSection[]
  expectedExamType: "jamb" | "waec"
  nowMs: number
}): SittingAdmissionResult | null {
  const { questions, sections, expectedExamType, nowMs } = input
  const maxYear = new Date(nowMs).getUTCFullYear()
  const seen = new Set<string>()
  const passageByGroup = new Map<string, { text: string; lastIndex: number }>()

  for (const [index, value] of questions.entries()) {
    const item = record(value)
    if (
      !item ||
      item.examType !== expectedExamType ||
      !plain(item.id, 200) ||
      !Number.isInteger(item.year) ||
      (item.year as number) < 1900 ||
      (item.year as number) > maxYear
    ) {
      return fail("bad-question")
    }

    const section = sections.find(
      (candidate) => index >= candidate.startIndex && index < candidate.endIndexExclusive,
    )
    if (!section || item.subject !== section.subject) {
      return fail("wrong-subject-section")
    }

    const provenance = record(item.provenance)
    if (
      provenance?.contentSource !== "historical" ||
      provenance.reviewStatus !== "approved"
    ) {
      return fail("unverified-provenance")
    }

    if (seen.has(item.id)) return fail("duplicate-question")
    seen.add(item.id)

    const text = item.text ?? item.questionHtml
    if (!plain(text, 12_000)) return fail("bad-question")

    const options = record(item.options)
    if (
      !options ||
      Object.keys(options).length !== OPTIONS.length ||
      !OPTIONS.every(
        (letter) =>
          Object.prototype.hasOwnProperty.call(options, letter) &&
          plain(options[letter], 4_000),
      )
    ) {
      return fail("unsupported-options")
    }

    if (
      item.imageUrl ||
      item.image ||
      containsUnrenderedMedia(text) ||
      Object.values(options).some((optionText) => containsUnrenderedMedia(optionText as string))
    ) {
      return fail("unsupported-media")
    }

    if (item.hasPassage === true) {
      if (!plain(item.category, 200) || !plain(item.section, 30_000)) {
        return fail("incomplete-passage")
      }
      if (containsUnrenderedMedia(item.section)) return fail("unsupported-media")
      const group = `${section.subject}:${item.category}`
      const previous = passageByGroup.get(group)
      if (previous && (previous.text !== item.section || previous.lastIndex !== index - 1)) {
        return fail("incomplete-passage")
      }
      passageByGroup.set(group, { text: item.section, lastIndex: index })
    } else if (
      (item.hasPassage != null && item.hasPassage !== false) ||
      item.section ||
      item.category
    ) {
      return fail("incomplete-passage")
    }
  }

  return null
}

/**
 * Validates an ordered 180-question JAMB sitting (60 English + 40 × 3 distinct electives).
 * Matches the PR #17 admission contract without exposing question content or answer keys.
 */
export function admitAlocJambSitting(input: {
  electives: readonly string[]
  session: unknown
  questions: unknown
  nowMs: number
}): SittingAdmissionResult {
  const { electives, nowMs } = input
  if (
    electives.length !== 3 ||
    new Set(electives).size !== 3 ||
    electives.some(
      (subject) => typeof subject !== "string" || !SLUG_RE.test(subject) || subject === ENGLISH,
    )
  ) {
    return fail("bad-subject-selection")
  }

  const session = record(record(input.session)?.data)
  if (
    !session ||
    session.preset !== ALOC_JAMB_PRESET ||
    !plain(session.sessionId, 200) ||
    !plain(session.expiresAt, 80) ||
    !Number.isFinite(nowMs)
  ) {
    return fail("bad-session")
  }

  const expires = Date.parse(session.expiresAt)
  if (!Number.isFinite(expires)) return fail("bad-session")
  if (expires - nowMs < JAMB_EXAM_SECONDS * 1_000) {
    return fail("insufficient-session-time")
  }

  const questions = record(input.questions)?.data
  if (session.totalQuestions !== 180 || !Array.isArray(questions) || questions.length !== 180) {
    return fail("bad-total")
  }

  const sections: AdmittedSection[] = [ENGLISH, ...electives].map((subject, index) => {
    const startIndex = index === 0 ? 0 : 60 + (index - 1) * 40
    const count = index === 0 ? 60 : 40
    return { subject, count, startIndex, endIndexExclusive: startIndex + count }
  })

  const validationError = validateOrderedQuestions({
    questions,
    sections,
    expectedExamType: "jamb",
    nowMs,
  })
  if (validationError) return validationError

  return { ok: true, assessmentSeconds: JAMB_EXAM_SECONDS, sections }
}

/**
 * Validates an ordered 50-question WAEC objective sitting for a single subject.
 */
export function admitWaecObjectiveSitting(input: {
  subject: string
  session: unknown
  questions: unknown
  nowMs: number
}): SittingAdmissionResult {
  const { subject, nowMs } = input
  if (typeof subject !== "string" || !SLUG_RE.test(subject)) {
    return fail("bad-subject-selection")
  }

  const session = record(record(input.session)?.data)
  if (
    !session ||
    session.preset !== WAEC_OBJECTIVE_PRESET ||
    !plain(session.sessionId, 200) ||
    !plain(session.expiresAt, 80) ||
    !Number.isFinite(nowMs)
  ) {
    return fail("bad-session")
  }

  const expires = Date.parse(session.expiresAt)
  if (!Number.isFinite(expires)) return fail("bad-session")
  if (expires - nowMs < WAEC_EXAM_SECONDS * 1_000) {
    return fail("insufficient-session-time")
  }

  const questions = record(input.questions)?.data
  if (session.totalQuestions !== 50 || !Array.isArray(questions) || questions.length !== 50) {
    return fail("bad-total")
  }

  const sections: AdmittedSection[] = [
    { subject, count: 50, startIndex: 0, endIndexExclusive: 50 },
  ]
  const validationError = validateOrderedQuestions({
    questions,
    sections,
    expectedExamType: "waec",
    nowMs,
  })
  if (validationError) return validationError

  return { ok: true, assessmentSeconds: WAEC_EXAM_SECONDS, sections }
}

/**
 * Preview-only validator for the 8-question / 5-minute quick demo mode.
 * Applies the exact same options, media, passage, duplicate, and provenance checks.
 */
export function admitQuickPreviewSitting(input: {
  board: "JAMB" | "WAEC"
  sections: readonly AdmittedSection[]
  session: unknown
  questions: unknown
  nowMs: number
}): SittingAdmissionResult {
  const { board, sections, nowMs } = input
  const session = record(record(input.session)?.data)
  if (
    !session ||
    session.preset !== QUICK_PREVIEW_PRESET ||
    !plain(session.sessionId, 200) ||
    !plain(session.expiresAt, 80) ||
    !Number.isFinite(nowMs)
  ) {
    return fail("bad-session")
  }

  const expires = Date.parse(session.expiresAt)
  if (!Number.isFinite(expires)) return fail("bad-session")
  if (expires - nowMs < QUICK_PREVIEW_SECONDS * 1_000) {
    return fail("insufficient-session-time")
  }

  const expectedTotal = sections.reduce((sum, s) => sum + s.count, 0)
  const questions = record(input.questions)?.data
  if (
    expectedTotal !== 8 ||
    session.totalQuestions !== 8 ||
    !Array.isArray(questions) ||
    questions.length !== 8
  ) {
    return fail("bad-total")
  }

  const validationError = validateOrderedQuestions({
    questions,
    sections,
    expectedExamType: board === "JAMB" ? "jamb" : "waec",
    nowMs,
  })
  if (validationError) return validationError

  return {
    ok: true,
    assessmentSeconds: QUICK_PREVIEW_SECONDS,
    sections: sections.map((section) => ({ ...section })),
  }
}
