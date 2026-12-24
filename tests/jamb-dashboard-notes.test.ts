import assert from "node:assert/strict"
import { test } from "node:test"
import { getJambDashboardSubjects, groupJambDashboardNotes, type JambNoteDocument } from "../lib/jamb-dashboard-notes"
import { normalizeLearnerProfile } from "../lib/learner-profile"

const selected = ["Mathematics", "English Language", "Physics", "Chemistry"]
const profile = (raw: Record<string, unknown> = {}) => normalizeLearnerProfile({
  learningMode: "exam", examType: "JAMB", examBoards: ["JAMB"], subjects: selected, onboardingCompleted: true, ...raw,
})
const note = (id: string, extra: Partial<JambNoteDocument> = {}): JambNoteDocument => ({
  id, classLevel: "JAMB", subject: "Mathematics", topicTitle: "Number bases", content: "A written lesson", ...extra,
})

test("JAMB-only dashboard uses saved subjects and no class feed", () => {
  assert.deepEqual(getJambDashboardSubjects(profile()), selected)
  assert.deepEqual(getJambDashboardSubjects(profile({ examType: "WAEC", examBoards: ["WAEC"] })), [])
  assert.deepEqual(getJambDashboardSubjects(profile({ learningMode: "school", classLevel: "SS 3" })), [])
  assert.deepEqual(getJambDashboardSubjects(profile({ subjects: [] })), [])
})

test("multi-board profile respects the intersection of saved and JAMB-specific subjects", () => {
  assert.deepEqual(getJambDashboardSubjects(profile({ examBoards: ["WAEC", "JAMB"], subjectsByBoard: { JAMB: ["physics", "Mathematics", "Government"] } })), ["Mathematics", "Physics"])
  assert.deepEqual(getJambDashboardSubjects(profile({ subjectsByBoard: { JAMB: [] } })), [])
})

test("only usable published JAMB note topics appear, ordered and linked by real IDs", () => {
  const groups = groupJambDashboardNotes(selected, [
    note("2", { chapter: 2, topicTitle: "Algebra" }),
    note("1", { chapter: 1 }),
    note("1", { chapter: 1 }),
    note("legacy", { subject: "Physics", topicTitle: "Motion" }),
    note("approved", { subject: "Physics", topicTitle: "Waves", isPublished: true, status: "published" }),
    note("waec", { classLevel: "WAEC" }),
    note("class", { classLevel: "SS 3" }),
    note("foreign", { subject: "Government" }),
    note("draft", { isPublished: false }),
    note("pending", { status: "staff_review" }),
    note("blank", { content: " " }),
    note("placeholder", { content: "This is a comprehensive overview of mathematics" }),
    note("no-title", { topicTitle: "" }),
  ])
  assert.deepEqual(groups.map(group => [group.subject, group.topics.map(topic => topic.id)]), [
    ["Mathematics", ["1", "2"]], ["English Language", []], ["Physics", ["legacy", "approved"]], ["Chemistry", []],
  ])
})

test("an empty bank displays an honest zero for every chosen subject", () => {
  assert.deepEqual(groupJambDashboardNotes(["Chemistry"], []), [{ subject: "Chemistry", topics: [] }])
})
