import assert from "node:assert/strict"
import { test } from "node:test"

import { getNavGroupsForLearner } from "../components/ui/nav-config"
import { SENIOR_EXAM_SUBJECTS } from "../lib/constants"
import {
  buildLearnerProfilePatch,
  getAllowedLessonTracks,
  getLearnerJourneyFlags,
  getPrimaryLessonTrack,
  getSavedSubjectLimit,
  getSelectableSubjectsForPath,
  isLessonAllowedForLearner,
  isSubjectAllowedForLearner,
  normalizeLearnerProfile,
  validateLearnerSetup,
} from "../lib/learner-profile"
import { resolveMockEligibility } from "../lib/mock-subject-matcher"
import { needsLearningSetup } from "../lib/onboarding"

function hasMockExamLink(showMockExamsNav: boolean): boolean {
  return getNavGroupsForLearner({ showMockExamsNav })
    .flatMap((group) => group.items)
    .some((item) => item.href === "/app/mock-exams")
}

test("learner journey matrix enforces nav, route, class-feed, and board rules for every track", () => {
  const cases = [
    {
      name: "JSS 1",
      raw: { learningMode: "school", classLevel: "JSS 1", subjects: ["Mathematics"], onboardingCompleted: true },
      showMock: false,
      classFeed: true,
      examOnly: false,
      jss3: false,
      boards: [],
    },
    {
      name: "JSS 2",
      raw: { learningMode: "school", classLevel: "JSS 2", subjects: ["Mathematics"], onboardingCompleted: true },
      showMock: false,
      classFeed: true,
      examOnly: false,
      jss3: false,
      boards: [],
    },
    {
      name: "JSS 3 without BECE",
      raw: { learningMode: "school", classLevel: "JSS 3", juniorExitPrep: false, subjects: ["Basic Science"], onboardingCompleted: true },
      showMock: false,
      classFeed: true,
      examOnly: false,
      jss3: true,
      boards: [],
    },
    {
      name: "JSS 3 with BECE + malformed WAEC board clamped",
      raw: { learningMode: "school", classLevel: "JSS 3", juniorExitPrep: true, examBoards: ["WAEC"], subjects: ["Basic Science"], onboardingCompleted: true },
      showMock: false,
      classFeed: true,
      examOnly: false,
      jss3: true,
      boards: [],
    },
    {
      name: "SS 1",
      raw: { learningMode: "school", classLevel: "SS 1", department: "Science", subjects: ["Physics"], onboardingCompleted: true },
      showMock: false,
      classFeed: true,
      examOnly: false,
      jss3: false,
      boards: [],
    },
    {
      name: "SS 2",
      raw: { learningMode: "school", classLevel: "SS 2", department: "Art", subjects: ["History"], onboardingCompleted: true },
      showMock: false,
      classFeed: true,
      examOnly: false,
      jss3: false,
      boards: [],
    },
    {
      name: "SS 3 explicit no exams",
      raw: { learningMode: "school", classLevel: "SS 3", examBoards: [], subjects: ["Biology"], onboardingCompleted: true },
      showMock: false,
      classFeed: true,
      examOnly: false,
      jss3: false,
      boards: [],
    },
    {
      name: "SS 3 WAEC only",
      raw: { learningMode: "school", classLevel: "SS 3", examBoards: ["WAEC"], subjects: ["Biology"], onboardingCompleted: true },
      showMock: true,
      classFeed: true,
      examOnly: false,
      jss3: false,
      boards: ["WAEC"],
    },
    {
      name: "SS 3 WAEC & NECO",
      raw: { learningMode: "school", classLevel: "SS 3", examBoards: ["WAEC", "NECO"], subjects: ["Biology"], onboardingCompleted: true },
      showMock: true,
      classFeed: true,
      examOnly: false,
      jss3: false,
      boards: ["WAEC", "NECO"],
    },
    {
      name: "JAMB only",
      raw: { learningMode: "exam", examType: "JAMB", examBoards: ["JAMB"], subjects: ["English Language", "Mathematics", "Physics", "Chemistry"], onboardingCompleted: true },
      showMock: true,
      classFeed: false,
      examOnly: true,
      jss3: false,
      boards: ["JAMB"],
    },
    {
      name: "JAMB + WAEC",
      raw: { learningMode: "exam", examType: "JAMB", examBoards: ["JAMB", "WAEC"], subjects: ["English Language", "Mathematics", "Physics", "Chemistry", "Biology"], onboardingCompleted: true },
      showMock: true,
      classFeed: false,
      examOnly: true,
      jss3: false,
      boards: ["JAMB", "WAEC"],
    },
    {
      name: "WAEC only",
      raw: { learningMode: "exam", examType: "WAEC", examBoards: ["WAEC"], subjects: ["Biology"], onboardingCompleted: true },
      showMock: true,
      classFeed: false,
      examOnly: true,
      jss3: false,
      boards: ["WAEC"],
    },
    {
      name: "NECO only",
      raw: { learningMode: "exam", examType: "NECO", examBoards: ["NECO"], subjects: ["Government"], onboardingCompleted: true },
      showMock: true,
      classFeed: false,
      examOnly: true,
      jss3: false,
      boards: ["NECO"],
    },
    {
      name: "Exam Other",
      raw: { learningMode: "exam", examType: "Other", examBoards: [], subjects: ["Mathematics"], onboardingCompleted: true },
      showMock: false,
      classFeed: false,
      examOnly: false,
      jss3: false,
      boards: [],
    },
    {
      name: "Self-paced without boards",
      raw: { learningMode: "self_learning", subjects: ["Mathematics"], onboardingCompleted: true },
      showMock: false,
      classFeed: false,
      examOnly: false,
      jss3: false,
      boards: [],
    },
  ]

  for (const item of cases) {
    const profile = normalizeLearnerProfile(item.raw)
    const flags = getLearnerJourneyFlags(profile)
    assert.equal(flags.showMockExamsNav, item.showMock, `${item.name}: showMockExamsNav`)
    assert.equal(flags.canAccessMockExamsRoute, item.showMock, `${item.name}: canAccessMockExamsRoute`)
    assert.equal(flags.showClassWorkFeed, item.classFeed, `${item.name}: showClassWorkFeed`)
    assert.equal(flags.isExamOnlyTrack, item.examOnly, `${item.name}: isExamOnlyTrack`)
    assert.equal(flags.isJss3JuniorTrack, item.jss3, `${item.name}: isJss3JuniorTrack`)
    assert.deepEqual(flags.eligibleMockBoards, item.boards, `${item.name}: eligibleMockBoards`)
    assert.equal(hasMockExamLink(flags.showMockExamsNav), item.showMock, `${item.name}: nav link presence`)
  }
})

test("legacy profiles backfill safely without re-onboarding or dropping CRS / IRK", () => {
  const legacySs3 = Object.freeze({
    onboardingCompleted: true,
    learningMode: "school",
    classLevel: "SS 3",
    subjects: Object.freeze(["English Language", "Mathematics", "CRS / IRK"]),
  })
  assert.equal(needsLearningSetup(legacySs3), false)
  const normalizedSs3 = normalizeLearnerProfile(legacySs3)
  assert.deepEqual(normalizedSs3.examBoards, ["WAEC", "NECO"])
  assert.equal(normalizedSs3.hasExplicitExamBoards, false)
  assert.deepEqual(normalizedSs3.subjects, ["English Language", "Mathematics", "CRS / IRK"])

  const legacyJamb = Object.freeze({
    onboardingCompleted: true,
    learningMode: "exam",
    examType: "JAMB",
    subjects: Object.freeze(["English Language", "Economics", "Commerce", "CRS / IRK"]),
  })
  assert.equal(needsLearningSetup(legacyJamb), false)
  const normalizedJamb = normalizeLearnerProfile(legacyJamb)
  assert.deepEqual(normalizedJamb.examBoards, ["JAMB"])
  assert.equal(normalizedJamb.subjects.includes("CRS / IRK"), true)

  const newExamBoardsOnly = {
    onboardingCompleted: true,
    learningMode: "exam",
    examBoards: ["WAEC"],
    subjects: ["Biology"],
  }
  assert.equal(needsLearningSetup(newExamBoardsOnly), false)

  const ss3NoExams = normalizeLearnerProfile({
    onboardingCompleted: true,
    learningMode: "school",
    classLevel: "SS 3",
    examBoards: [],
    subjects: ["Biology"],
  })
  const eligibility = resolveMockEligibility(ss3NoExams)
  assert.equal(eligibility.eligible, false)
  if (!eligibility.eligible) assert.equal(eligibility.reason, "ss3_no_exams_selected")
})

test("SENIOR_EXAM_SUBJECTS excludes JSS-only subjects and combined CRS / IRK", () => {
  const excluded = [
    "Basic Science",
    "Basic Technology",
    "Social Studies",
    "Creative Arts",
    "Computer Studies",
    "Physical & Health Education",
    "CRS / IRK",
  ]
  for (const name of excluded) {
    assert.equal((SENIOR_EXAM_SUBJECTS as readonly string[]).includes(name), false, `${name} must not appear in exam track`)
  }
  assert.equal((SENIOR_EXAM_SUBJECTS as readonly string[]).includes("Christian Religious Studies"), true)
  assert.equal((SENIOR_EXAM_SUBJECTS as readonly string[]).includes("Islamic Religious Studies"), true)

  const examList = getSelectableSubjectsForPath({ learningMode: "exam", classLevel: null, department: null })
  assert.deepEqual(examList, SENIOR_EXAM_SUBJECTS)
})

test("validateLearnerSetup and buildLearnerProfilePatch enforce limits and preserve history fields", () => {
  assert.equal(getSavedSubjectLimit({ learningMode: "exam", examBoards: ["JAMB"], isPro: false }), 4)
  assert.equal(getSavedSubjectLimit({ learningMode: "exam", examBoards: ["JAMB", "WAEC"], isPro: false }), 9)
  assert.equal(getSavedSubjectLimit({ learningMode: "school", examBoards: ["WAEC"], isPro: false }), 9)
  assert.equal(getSavedSubjectLimit({ learningMode: "exam", examBoards: ["JAMB"], isPro: true }), Infinity)

  const missingEnglish = validateLearnerSetup({
    learningMode: "exam",
    classLevel: null,
    department: null,
    schoolName: "",
    examType: "JAMB",
    examBoards: ["JAMB"],
    juniorExitPrep: false,
    subjects: ["Mathematics", "Physics", "Chemistry"],
    studyEmailsEnabled: true,
  })
  assert.equal(missingEnglish.ok, false)

  const tooFewJamb = validateLearnerSetup({
    learningMode: "exam",
    classLevel: null,
    department: null,
    schoolName: "",
    examType: "JAMB",
    examBoards: ["JAMB"],
    juniorExitPrep: false,
    subjects: ["English Language", "Mathematics", "Physics"],
    studyEmailsEnabled: true,
  })
  assert.equal(tooFewJamb.ok, false)

  const validJambWaec = validateLearnerSetup({
    learningMode: "exam",
    classLevel: null,
    department: null,
    schoolName: "",
    examType: "JAMB",
    examBoards: ["JAMB", "WAEC"],
    juniorExitPrep: false,
    subjects: ["English Language", "Mathematics", "Physics", "Chemistry", "Biology"],
    studyEmailsEnabled: true,
  })
  assert.equal(validJambWaec.ok, true)

  const patch = buildLearnerProfilePatch({
    learningMode: "exam",
    classLevel: "JSS 3",
    department: "Science",
    schoolName: "Should clear",
    examType: "JAMB",
    examBoards: ["JAMB", "WAEC"],
    juniorExitPrep: true,
    subjects: ["English Language", "Mathematics", "Physics", "Chemistry", "Biology"],
    studyEmailsEnabled: false,
  })
  assert.equal(patch.classLevel, null)
  assert.equal(patch.department, null)
  assert.equal(patch.schoolName, null)
  assert.equal(patch.juniorExitPrep, false)
  assert.deepEqual(patch.examBoards, ["JAMB", "WAEC"])

  for (const forbiddenHistoryKey of [
    "xp",
    "streak",
    "longestStreak",
    "completedLessons",
    "completedTopics",
    "completedQuizzes",
    "badges",
    "subjectsStudied",
    "lastMockExamDate",
  ]) {
    assert.equal(forbiddenHistoryKey in patch, false, `Patch must never touch ${forbiddenHistoryKey}`)
  }
})

test("new onboarding and eligibility copy never leaks provider names or technical identifiers", () => {
  const forbidden = /\b(aloc|jamb_utme_180|waec_standard_50|slug|503|429)\b/i
  const messages = [
    validateLearnerSetup({ learningMode: null, classLevel: null, department: null, schoolName: "", examType: null, examBoards: [], juniorExitPrep: false, subjects: [], studyEmailsEnabled: true }),
    validateLearnerSetup({ learningMode: "school", classLevel: null, department: null, schoolName: "", examType: null, examBoards: [], juniorExitPrep: false, subjects: [], studyEmailsEnabled: true }),
    validateLearnerSetup({ learningMode: "exam", classLevel: null, department: null, schoolName: "", examType: null, examBoards: [], juniorExitPrep: false, subjects: [], studyEmailsEnabled: true }),
    validateLearnerSetup({ learningMode: "exam", classLevel: null, department: null, schoolName: "", examType: "JAMB", examBoards: ["JAMB"], juniorExitPrep: false, subjects: ["Mathematics"], studyEmailsEnabled: true }),
  ]
  for (const result of messages) {
    if (!result.ok) assert.doesNotMatch(result.message, forbidden)
  }
  const ss3None = resolveMockEligibility({
    learningMode: "school",
    classLevel: "SS 3",
    examType: null,
    examBoards: [],
    hasExplicitExamBoards: true,
    subjects: ["Biology"],
  })
  if (!ss3None.eligible) {
    assert.doesNotMatch(ss3None.title, forbidden)
    assert.doesNotMatch(ss3None.detail, forbidden)
  }
})

test("strict track and subject enforcement limits every student to what they are learning", () => {
  const jambOnly = normalizeLearnerProfile({
    learningMode: "exam",
    examType: "JAMB",
    examBoards: ["JAMB"],
    subjects: ["English Language", "Mathematics", "Physics", "Chemistry"],
    onboardingCompleted: true,
  })
  assert.deepEqual(getAllowedLessonTracks(jambOnly), ["JAMB"])
  assert.equal(getPrimaryLessonTrack(jambOnly), "JAMB")
  assert.equal(isLessonAllowedForLearner(jambOnly, { classLevel: "JAMB", subject: "Physics" }), true)
  assert.equal(isLessonAllowedForLearner(jambOnly, { classLevel: "WAEC", subject: "Physics" }), false)
  assert.equal(isLessonAllowedForLearner(jambOnly, { classLevel: "SS 3", subject: "Physics" }), false)
  assert.equal(isLessonAllowedForLearner(jambOnly, { classLevel: "JAMB", subject: "Biology" }), false)
  assert.equal(isSubjectAllowedForLearner(jambOnly, "physics"), true)
  assert.equal(isSubjectAllowedForLearner(jambOnly, "Economics"), false)

  const waecAndJamb = normalizeLearnerProfile({
    learningMode: "exam",
    examType: "JAMB",
    examBoards: ["JAMB", "WAEC"],
    subjects: ["English Language", "Mathematics", "Biology"],
    onboardingCompleted: true,
  })
  assert.deepEqual(getAllowedLessonTracks(waecAndJamb), ["JAMB", "WAEC"])

  const waecOnly = normalizeLearnerProfile({
    learningMode: "exam",
    examType: "WAEC",
    examBoards: ["WAEC"],
    subjects: ["Biology"],
    onboardingCompleted: true,
  })
  assert.deepEqual(getAllowedLessonTracks(waecOnly), ["WAEC"])
  assert.equal(isLessonAllowedForLearner(waecOnly, { classLevel: "JAMB", subject: "Biology" }), false)

  const necoOnly = normalizeLearnerProfile({
    learningMode: "exam",
    examType: "NECO",
    examBoards: ["NECO"],
    subjects: ["Government"],
    onboardingCompleted: true,
  })
  assert.deepEqual(getAllowedLessonTracks(necoOnly), ["WAEC"])

  const ss3Waec = normalizeLearnerProfile({
    learningMode: "school",
    classLevel: "SS 3",
    department: "Science",
    examBoards: ["WAEC"],
    subjects: ["Mathematics", "Physics"],
    onboardingCompleted: true,
  })
  assert.deepEqual(getAllowedLessonTracks(ss3Waec), ["SS 3", "WAEC"])
  assert.equal(isLessonAllowedForLearner(ss3Waec, { classLevel: "SS 2", subject: "Physics" }), false)
  assert.equal(isLessonAllowedForLearner(ss3Waec, { classLevel: "JAMB", subject: "Physics" }), false)

  const ss3NoExams = normalizeLearnerProfile({
    learningMode: "school",
    classLevel: "SS 3",
    department: "Art",
    examBoards: [],
    subjects: ["Literature in English"],
    onboardingCompleted: true,
  })
  assert.deepEqual(getAllowedLessonTracks(ss3NoExams), ["SS 3"])

  const jss2 = normalizeLearnerProfile({
    learningMode: "school",
    classLevel: "JSS 2",
    subjects: ["Basic Science", "Mathematics"],
    onboardingCompleted: true,
  })
  assert.deepEqual(getAllowedLessonTracks(jss2), ["JSS 2"])
  assert.equal(isLessonAllowedForLearner(jss2, { classLevel: "JSS 2", subject: "Basic Science" }), true)
  assert.equal(isLessonAllowedForLearner(jss2, { classLevel: "SS 1", subject: "Basic Science" }), false)
  assert.equal(isLessonAllowedForLearner(jss2, { classLevel: "JSS 2", subject: "Physics" }), false)
})
