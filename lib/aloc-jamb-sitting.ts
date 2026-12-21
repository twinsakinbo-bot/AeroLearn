// Offline acceptance contract only. This module has no transport or persistence.
// See docs/aloc-mock-readiness.md before connecting it to any provider account.
export const ALOC_JAMB_PRESET = "jamb_utme_180"
export const JAMB_EXAM_SECONDS = 7_200
const OPTIONS = ["a", "b", "c", "d"] as const
const ENGLISH = "english"
const slug = /^[a-z][a-z0-9_-]{0,49}$/

type Failure =
  | "bad-subject-selection" | "bad-session" | "insufficient-session-time"
  | "bad-total" | "bad-question" | "wrong-subject-section"
  | "unverified-provenance" | "duplicate-question" | "unsupported-options"
  | "unsupported-media" | "incomplete-passage"

type Section = { subject: string; count: number; startIndex: number; endIndexExclusive: number }
type Assessment = { ok: false; reason: Failure } | {
  ok: true
  assessmentSeconds: number
  sections: Section[]
}
const fail = (reason: Failure): Assessment => ({ ok: false, reason })

const record = (value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null
const plain = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.length <= max
const containsUnrenderedMedia = (value: string) => /<(?:img|picture|svg|video|audio|iframe|table|math)\b|!\[[^\]]*\]\(/i.test(value)

/**
 * Validates the ordered questions for an invented or later contract-verified sitting.
 * `electives` are trusted server-side canonical provider slugs in chosen order;
 * "english" is this adapter's internal compulsory subject, not an outbound claim.
 * A provider-specific translator must map its verified English slug before use.
 * Returns no session token, item text, option text, answers or raw provider content.
 * This does not activate delivery, verify rights, or supply a grade/review contract.
 */
export function admitAlocJambSitting(input: {
  electives: readonly string[]
  session: unknown
  questions: unknown
  nowMs: number
}): Assessment {
  const { electives, nowMs } = input
  if (electives.length !== 3 || new Set(electives).size !== 3 ||
      electives.some(subject => typeof subject !== "string" || !slug.test(subject) || subject === ENGLISH)) {
    return fail("bad-subject-selection")
  }
  // Documented session envelope and the direct questions list are separate calls.
  const session = record(record(input.session)?.data)
  if (!session || session.preset !== ALOC_JAMB_PRESET || !plain(session.sessionId, 200) ||
      !plain(session.expiresAt, 80) || !Number.isFinite(nowMs)) return fail("bad-session")
  const expires = Date.parse(session.expiresAt)
  if (!Number.isFinite(expires)) return fail("bad-session")
  if (expires - nowMs < JAMB_EXAM_SECONDS * 1_000) return fail("insufficient-session-time")
  const questions = record(input.questions)?.data
  if (session.totalQuestions !== 180 || !Array.isArray(questions) || questions.length !== 180) {
    return fail("bad-total")
  }

  const sections = [ENGLISH, ...electives].map((subject, index) => {
    const startIndex = index === 0 ? 0 : 60 + (index - 1) * 40
    const count = index === 0 ? 60 : 40
    return { subject, count, startIndex, endIndexExclusive: startIndex + count }
  })
  const seen = new Set<string>()
  const passageByGroup = new Map<string, { text: string; lastIndex: number }>()
  for (const [index, value] of questions.entries()) {
    const item = record(value)
    if (!item || item.examType !== "jamb" || !plain(item.id, 200) ||
        !Number.isInteger(item.year) || (item.year as number) < 1900 ||
        (item.year as number) > new Date(nowMs).getUTCFullYear()) return fail("bad-question")
    const subject = sections[index < 60 ? 0 : 1 + Math.floor((index - 60) / 40)].subject
    if (item.subject !== subject) return fail("wrong-subject-section")
    const provenance = record(item.provenance)
    if (provenance?.contentSource !== "historical" || provenance.reviewStatus !== "approved") {
      return fail("unverified-provenance")
    }
    if (seen.has(item.id)) return fail("duplicate-question")
    seen.add(item.id)
    const text = item.text ?? item.questionHtml
    if (!plain(text, 12_000)) return fail("bad-question")
    const options = record(item.options)
    if (!options || Object.keys(options).length !== OPTIONS.length ||
        !OPTIONS.every(letter => Object.prototype.hasOwnProperty.call(options, letter) && plain(options[letter], 4_000))) {
      return fail("unsupported-options")
    }
    if (item.imageUrl || item.image || containsUnrenderedMedia(text) || Object.values(options).some(value => containsUnrenderedMedia(value as string))) {
      return fail("unsupported-media")
    }
    if (item.hasPassage === true) {
      if (!plain(item.category, 200) || !plain(item.section, 30_000)) return fail("incomplete-passage")
      if (containsUnrenderedMedia(item.section)) return fail("unsupported-media")
      const group = subject + ":" + item.category
      const previous = passageByGroup.get(group)
      if (previous && (previous.text !== item.section || previous.lastIndex !== index - 1)) {
        return fail("incomplete-passage")
      }
      passageByGroup.set(group, { text: item.section, lastIndex: index })
    } else if ((item.hasPassage != null && item.hasPassage !== false) || item.section || item.category) {
      return fail("incomplete-passage")
    }
  }
  return { ok: true, assessmentSeconds: JAMB_EXAM_SECONDS, sections }
}
