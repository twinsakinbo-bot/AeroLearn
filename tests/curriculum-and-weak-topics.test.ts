import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"

import {
  CURRICULUM_SUBJECT_COVERAGE,
  ROLLOUT_LESSONS,
  type QuickCheckOption,
} from "../lib/curriculum-catalog"
import {
  MIN_TOPIC_EVIDENCE,
  analyzeTopicPerformance,
  buildSubjectEvidenceNote,
} from "../lib/weak-topic-engine"

const ROOT = resolve(__dirname, "..")
const OPTIONS: readonly QuickCheckOption[] = ["A", "B", "C", "D"]

describe("curriculum rollout catalog and provenance", () => {
  it("covers all 4 starter rollout subjects with complete syllabus provenance", () => {
    const subjects = ROLLOUT_LESSONS.map((lesson) => lesson.subject)
    assert.deepEqual(subjects, [
      "English Language",
      "Mathematics",
      "Physics",
      "Chemistry",
    ])

    for (const lesson of ROLLOUT_LESSONS) {
      assert.equal(lesson.provenance.sourceUrl, "https://ibass.jamb.gov.ng/e-syllabus")
      assert.equal(lesson.provenance.sourceLabel, "Current JAMB IBASS syllabus topics")
      assert.equal(lesson.provenance.reviewStatus, "approved")
      assert.equal(lesson.provenance.contentIdentity, "original_syllabus_aligned")
      assert.ok(lesson.provenance.objective.trim().length > 10)
      assert.ok(lesson.provenance.pageRef.trim().length > 5)
      assert.ok(lesson.provenance.nerdcClassFit.trim().length > 5)
      assert.ok(lesson.provenance.retrievedAt.length === 10)
      assert.ok(lesson.workedExample.steps.length >= 3)
      assert.ok(lesson.commonMistake.trap.trim().length > 5)
      assert.ok(lesson.commonMistake.fix.trim().length > 5)
    }

    const mappedCount = CURRICULUM_SUBJECT_COVERAGE.filter(
      (item) => item.status === "approved_starter",
    ).length
    const unmappedCount = CURRICULUM_SUBJECT_COVERAGE.filter(
      (item) => item.status === "not_yet_mapped",
    ).length
    assert.equal(mappedCount, 4)
    assert.ok(unmappedCount >= 3)
  })

  it("ships 3 verified A-D quick-check questions per lesson with distinct options and explanations", () => {
    for (const lesson of ROLLOUT_LESSONS) {
      assert.equal(lesson.quickCheck.length, 3)
      for (const question of lesson.quickCheck) {
        assert.equal(question.topicId, lesson.topicId)
        assert.ok(OPTIONS.includes(question.correctOption))
        const values = OPTIONS.map((letter) => question.options[letter].trim())
        assert.equal(values.every((v) => v.length > 0), true)
        assert.equal(new Set(values).size, 4, `Options must be distinct in ${question.id}`)
        assert.ok(question.explanation.trim().length > 10)
      }
    }
  })

  it("makes no fake 2027 official or provider/jargon claims", () => {
    const catalogSrc = readFileSync(resolve(ROOT, "lib/curriculum-catalog.ts"), "utf8")
    const uiSrc = readFileSync(
      resolve(ROOT, "components/learn/CurriculumReviewPreviewHarness.tsx"),
      "utf8",
    )
    const banned = /\b(2027 official|official past question|aloc|jamb_utme_180|waec_standard_50|slug:|preset:|503|429)\b/i
    assert.equal(banned.test(catalogSrc), false, "curriculum-catalog.ts must not contain banned claims or jargon")
    assert.equal(banned.test(uiSrc), false, "CurriculumReviewPreviewHarness.tsx must not contain banned claims or jargon")
  })
})

describe("evidence-based weak-topic engine", () => {
  it("refuses to mark topics with fewer than 3 answers as weak", () => {
    const singleWrong = analyzeTopicPerformance(
      [{ topicId: "phy-current-electricity", isCorrect: false }],
      ROLLOUT_LESSONS,
    )
    const phy = singleWrong.find((r) => r.topicId === "phy-current-electricity")!
    assert.equal(phy.status, "insufficient_evidence")
    assert.ok(phy.reason.includes(`${MIN_TOPIC_EVIDENCE - 1} more`))

    const twoWrong = analyzeTopicPerformance(
      [
        { topicId: "phy-current-electricity", isCorrect: false },
        { topicId: "phy-current-electricity", isCorrect: false },
      ],
      ROLLOUT_LESSONS,
    )
    const phy2 = twoWrong.find((r) => r.topicId === "phy-current-electricity")!
    assert.equal(phy2.status, "insufficient_evidence")
  })

  it("flags <50% at >=3 answers as weak, ranks weakest first, and gives a concrete reason + lesson link", () => {
    const rows = analyzeTopicPerformance(
      [
        { topicId: "phy-current-electricity", isCorrect: true },
        { topicId: "phy-current-electricity", isCorrect: false },
        { topicId: "phy-current-electricity", isCorrect: false },
        { topicId: "math-ap", isCorrect: true },
        { topicId: "math-ap", isCorrect: true },
        { topicId: "math-ap", isCorrect: true },
        { topicId: "chem-stoichiometry", isCorrect: true },
        { topicId: "chem-stoichiometry", isCorrect: true },
        { topicId: "chem-stoichiometry", isCorrect: false },
      ],
      ROLLOUT_LESSONS,
    )

    assert.equal(rows[0].topicId, "phy-current-electricity")
    assert.equal(rows[0].status, "weak")
    assert.equal(rows[0].accuracy, 33)
    assert.equal(rows[0].recommendedLessonId, "lesson-phy-electricity")
    assert.ok(rows[0].reason.includes("1 of 3 right (33%)"))

    assert.equal(rows[1].topicId, "chem-stoichiometry")
    assert.equal(rows[1].status, "moderate")
    assert.equal(rows[1].accuracy, 67)

    const math = rows.find((r) => r.topicId === "math-ap")!
    assert.equal(math.status, "strong")
    assert.equal(math.accuracy, 100)
  })

  it("builds honest subject evidence notes for /app/weak-topics", () => {
    assert.ok(buildSubjectEvidenceNote({ subject: "Physics", attempted: 2, correct: 0, accuracy: 0 }).includes("3 more questions"))
    assert.ok(buildSubjectEvidenceNote({ subject: "Physics", attempted: 5, correct: 1, accuracy: 20 }).includes("Suggested because you got 1 of 5 right (20%)"))
    assert.ok(buildSubjectEvidenceNote({ subject: "Physics", attempted: 5, correct: 4, accuracy: 80 }).includes("Solid evidence"))
  })
})
