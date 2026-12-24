import { getAllowedLessonTracks, getLearnerJourneyFlags, type NormalizedLearnerProfile } from "./learner-profile"

export type JambNoteTopic = { id: string; title: string; chapter: number }
export type JambNoteGroup = { subject: string; topics: JambNoteTopic[] }
export type JambNoteDocument = { id: string; subject?: unknown; classLevel?: unknown; topicTitle?: unknown; content?: unknown; chapter?: unknown; isPublished?: unknown; status?: unknown }

const normalize = (value: string) => value.trim().toLowerCase()

/** Only the JAMB subjects saved by the currently eligible exam-only learner. */
export function getJambDashboardSubjects(profile: NormalizedLearnerProfile): string[] {
  if (!getLearnerJourneyFlags(profile).isExamOnlyTrack || !getAllowedLessonTracks(profile).includes("JAMB")) return []
  const boardSubjects = profile.subjectsByBoard?.JAMB
  const allowed = boardSubjects === undefined ? null : new Set(boardSubjects.map(normalize))
  const seen = new Set<string>()
  return profile.subjects.filter(subject => {
    const key = normalize(subject)
    if (!key || seen.has(key) || (allowed && !allowed.has(key))) return false
    seen.add(key)
    return true
  })
}

/** Lesson documents are the published syllabus notes used by the existing Learn reader.
 * Legacy published documents may omit isPublished; explicit drafts and placeholder/empty notes are never advertised.
 */
export function groupJambDashboardNotes(subjects: readonly string[], documents: readonly JambNoteDocument[]): JambNoteGroup[] {
  return subjects.map(subject => {
    const seen = new Set<string>()
    const topics: JambNoteTopic[] = []
    for (const row of documents) {
      if (row.classLevel !== "JAMB" || typeof row.subject !== "string" || normalize(row.subject) !== normalize(subject)) continue
      if (row.isPublished === false || (typeof row.status === "string" && row.status !== "published")) continue
      if (typeof row.id !== "string" || !row.id.trim() || seen.has(row.id)) continue
      if (typeof row.topicTitle !== "string" || !row.topicTitle.trim() || typeof row.content !== "string" || !row.content.trim() || row.content.includes("This is a comprehensive overview of")) continue
      seen.add(row.id)
      const chapter = typeof row.chapter === "number" && Number.isFinite(row.chapter) ? row.chapter : Number.MAX_SAFE_INTEGER
      topics.push({ id: row.id, title: row.topicTitle.trim(), chapter })
    }
    topics.sort((a, b) => a.chapter - b.chapter || a.title.localeCompare(b.title) || a.id.localeCompare(b.id))
    return { subject, topics }
  })
}
