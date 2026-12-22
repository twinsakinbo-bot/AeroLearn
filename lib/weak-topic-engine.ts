import type { RolloutLesson } from "./curriculum-catalog"

export const MIN_TOPIC_EVIDENCE = 3
export const MIN_SUBJECT_EVIDENCE = 5

export type TopicStrengthStatus = "weak" | "moderate" | "strong" | "insufficient_evidence"

export interface TopicAttemptRecord {
  readonly topicId: string
  readonly isCorrect: boolean
}

export interface TopicPerformanceRecommendation {
  readonly topicId: string
  readonly subject: string
  readonly topicTitle: string
  readonly recommendedLessonId: string | null
  readonly attempted: number
  readonly correct: number
  readonly accuracy: number
  readonly status: TopicStrengthStatus
  readonly statusLabel: "Needs review" | "Getting there" | "Solid" | "Need more answers"
  readonly reason: string
}

const RANK_ORDER: Readonly<Record<TopicStrengthStatus, number>> = {
  weak: 0,
  moderate: 1,
  insufficient_evidence: 2,
  strong: 3,
}

/**
 * Evaluates topic-level quick-check accuracy with strict minimum evidence.
 * Refuses to flag a topic as weak from fewer than `MIN_TOPIC_EVIDENCE` answers (no single-guess verdicts).
 */
export function analyzeTopicPerformance(
  attempts: readonly TopicAttemptRecord[],
  catalogLessons: readonly RolloutLesson[],
): TopicPerformanceRecommendation[] {
  const lessonsByTopic = new Map<string, RolloutLesson>()
  for (const lesson of catalogLessons) {
    lessonsByTopic.set(lesson.topicId, lesson)
  }

  const buckets = new Map<string, { attempted: number; correct: number }>()
  for (const lesson of catalogLessons) {
    buckets.set(lesson.topicId, { attempted: 0, correct: 0 })
  }

  for (const record of attempts) {
    const existing = buckets.get(record.topicId) ?? { attempted: 0, correct: 0 }
    existing.attempted += 1
    if (record.isCorrect) existing.correct += 1
    buckets.set(record.topicId, existing)
  }

  const rows: TopicPerformanceRecommendation[] = []

  for (const [topicId, stats] of buckets.entries()) {
    const lesson = lessonsByTopic.get(topicId)
    const subject = lesson?.subject ?? "General"
    const topicTitle = lesson?.topicTitle ?? topicId
    const recommendedLessonId = lesson?.id ?? null
    const accuracy =
      stats.attempted > 0 ? Math.round((stats.correct / stats.attempted) * 100) : 0

    let status: TopicStrengthStatus
    let statusLabel: TopicPerformanceRecommendation["statusLabel"]
    let reason: string

    if (stats.attempted < MIN_TOPIC_EVIDENCE) {
      status = "insufficient_evidence"
      statusLabel = "Need more answers"
      const remaining = MIN_TOPIC_EVIDENCE - stats.attempted
      reason =
        stats.attempted === 0
          ? `Answer at least ${MIN_TOPIC_EVIDENCE} quick-check questions in ${topicTitle} before we recommend a focus area.`
          : `You answered ${stats.attempted} so far — answer ${remaining} more question${remaining === 1 ? "" : "s"} in ${topicTitle} before we recommend a focus area.`
    } else if (accuracy < 50) {
      status = "weak"
      statusLabel = "Needs review"
      reason = `You got ${stats.correct} of ${stats.attempted} right (${accuracy}%) in ${topicTitle} — review the worked example and retry the quick check.`
    } else if (accuracy < 75) {
      status = "moderate"
      statusLabel = "Getting there"
      reason = `You got ${stats.correct} of ${stats.attempted} right (${accuracy}%) in ${topicTitle} — check the common mistake callout to lock in full accuracy.`
    } else {
      status = "strong"
      statusLabel = "Solid"
      reason = `Strong work: ${stats.correct} of ${stats.attempted} right (${accuracy}%) in ${topicTitle}.`
    }

    rows.push({
      topicId,
      subject,
      topicTitle,
      recommendedLessonId,
      attempted: stats.attempted,
      correct: stats.correct,
      accuracy,
      status,
      statusLabel,
      reason,
    })
  }

  return rows.sort((a, b) => {
    const rankDiff = RANK_ORDER[a.status] - RANK_ORDER[b.status]
    if (rankDiff !== 0) return rankDiff
    if (a.status === "insufficient_evidence" && b.status === "insufficient_evidence") {
      return b.attempted - a.attempted || a.topicTitle.localeCompare(b.topicTitle)
    }
    return a.accuracy - b.accuracy || b.attempted - a.attempted
  })
}

export function buildSubjectEvidenceNote(input: {
  subject: string
  attempted: number
  correct: number
  accuracy: number
  minSample?: number
}): string {
  const minSample = input.minSample ?? MIN_SUBJECT_EVIDENCE
  if (input.attempted < minSample) {
    const needed = minSample - input.attempted
    return input.attempted === 0
      ? `No answers yet — complete at least ${minSample} questions in ${input.subject} for a recommendation.`
      : `${input.correct} of ${input.attempted} right so far — ${needed} more question${needed === 1 ? "" : "s"} needed before suggesting revision.`
  }
  if (input.accuracy < 40) {
    return `Suggested because you got ${input.correct} of ${input.attempted} right (${input.accuracy}%) — revisit key worked examples in ${input.subject}.`
  }
  if (input.accuracy < 70) {
    return `Getting steady at ${input.correct} of ${input.attempted} right (${input.accuracy}%) — short targeted practice helps close remaining gaps.`
  }
  return `Solid evidence: ${input.correct} of ${input.attempted} right (${input.accuracy}%).`
}
