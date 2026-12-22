import {
  CLASS_LEVELS,
  DEPARTMENTS,
  EXAM_TYPES,
  JSS_SUBJECTS,
  SENIOR_EXAM_SUBJECTS,
  SS_SUBJECTS_BY_DEPARTMENT,
  SUBJECTS,
  type ClassLevel,
  type Department,
  type ExamType,
  type LearningMode,
} from "./constants"
import { MOCK_EXAM_BOARDS, type MockExamBoard } from "./mock-subject-catalog"

export interface NormalizedLearnerProfile {
  readonly learningMode: LearningMode | null
  readonly classLevel: ClassLevel | null
  readonly department: Department | null
  readonly schoolName: string
  readonly examType: ExamType | null
  readonly examBoards: readonly MockExamBoard[]
  readonly hasExplicitExamBoards: boolean
  readonly juniorExitPrep: boolean
  readonly subjects: readonly string[]
  readonly subjectsByBoard?: Partial<Record<MockExamBoard, readonly string[]>>
  readonly onboardingCompleted: boolean
}

export type LearnerRouteGuardReason =
  | "eligible"
  | "class_not_eligible"
  | "jss3_bece_pending"
  | "ss3_no_exams_selected"
  | "no_supported_exam_board"

export interface LearnerJourneyFlags {
  readonly showMockExamsNav: boolean
  readonly canAccessMockExamsRoute: boolean
  readonly showClassWorkFeed: boolean
  readonly isExamOnlyTrack: boolean
  readonly isJss3JuniorTrack: boolean
  readonly eligibleMockBoards: readonly MockExamBoard[]
  readonly routeGuardReason: LearnerRouteGuardReason
}

export interface LearnerSetupDraft {
  learningMode: LearningMode | "" | null
  classLevel: ClassLevel | "" | null
  department: Department | "" | null
  schoolName: string
  examType: ExamType | "" | null
  examBoards: readonly MockExamBoard[]
  juniorExitPrep: boolean
  subjects: readonly string[]
  studyEmailsEnabled: boolean
}

export type SetupValidationResult =
  | { ok: true }
  | { ok: false; field: "learningMode" | "classLevel" | "department" | "examBoards" | "subjects"; message: string }

function isValidBoard(value: unknown): value is MockExamBoard {
  return typeof value === "string" && (MOCK_EXAM_BOARDS as readonly string[]).includes(value)
}

function dedupeBoards(boards: readonly MockExamBoard[]): MockExamBoard[] {
  const seen = new Set<MockExamBoard>()
  const result: MockExamBoard[] = []
  for (const board of boards) {
    if (isValidBoard(board) && !seen.has(board)) {
      seen.add(board)
      result.push(board)
    }
  }
  return result
}

function dedupeStrings(values: readonly unknown[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of values) {
    if (typeof raw !== "string") continue
    const trimmed = raw.trim()
    if (!trimmed || seen.has(trimmed)) continue
    seen.add(trimmed)
    result.push(trimmed)
  }
  return result
}

function normalizeClassLevel(value: unknown): ClassLevel | null {
  if (typeof value !== "string") return null
  const exact = CLASS_LEVELS.find((level) => level === value)
  if (exact) return exact
  const compact = value.trim().toUpperCase().replace(/\s+/g, "")
  return CLASS_LEVELS.find((level) => level.replace(/\s+/g, "").toUpperCase() === compact) ?? null
}

/**
 * Safely reads both legacy profiles (no `examBoards` / `juniorExitPrep`) and new profiles
 * without mutating the source object or dropping legacy subject labels like `"CRS / IRK"`.
 */
export function normalizeLearnerProfile(
  raw: Record<string, unknown> | null | undefined,
): NormalizedLearnerProfile {
  const rawMode = raw?.learningMode
  const learningMode: LearningMode | null =
    rawMode === "school" || rawMode === "exam" || rawMode === "self_learning" ? rawMode : null

  const classLevel = normalizeClassLevel(raw?.classLevel)
  const department: Department | null =
    DEPARTMENTS.find((item) => item === raw?.department) ?? null
  const schoolName = typeof raw?.schoolName === "string" ? raw.schoolName.trim().slice(0, 100) : ""
  const examType: ExamType | null =
    EXAM_TYPES.find((item) => item === raw?.examType) ?? null

  const subjects = Array.isArray(raw?.subjects) ? dedupeStrings(raw.subjects) : []
  const juniorExitPrep = raw?.juniorExitPrep === true && classLevel === "JSS 3"

  let subjectsByBoard: Partial<Record<MockExamBoard, readonly string[]>> | undefined
  if (raw?.subjectsByBoard && typeof raw.subjectsByBoard === "object" && !Array.isArray(raw.subjectsByBoard)) {
    const parsed: Partial<Record<MockExamBoard, readonly string[]>> = {}
    const record = raw.subjectsByBoard as Record<string, unknown>
    for (const key of Object.keys(record)) {
      if (!isValidBoard(key)) continue
      const list = record[key]
      if (Array.isArray(list)) {
        parsed[key] = dedupeStrings(list)
      }
    }
    if (Object.keys(parsed).length > 0) subjectsByBoard = parsed
  }

  const hasExplicitExamBoards = Array.isArray(raw?.examBoards)
  let examBoards: MockExamBoard[]
  if (hasExplicitExamBoards) {
    examBoards = dedupeBoards((raw!.examBoards as unknown[]).filter(isValidBoard))
  } else if (learningMode === "exam" && isValidBoard(examType)) {
    examBoards = [examType]
  } else if (learningMode === "school" && classLevel === "SS 3") {
    // Safe legacy backfill for existing SS 3 school accounts without explicit examBoards.
    examBoards = ["WAEC", "NECO"]
  } else {
    examBoards = []
  }

  // Hard guardrail: junior and non-exit school classes can never hold senior mock boards.
  if (learningMode === "school" && classLevel !== "SS 3") {
    examBoards = []
  }

  return {
    learningMode,
    classLevel,
    department,
    schoolName,
    examType,
    examBoards,
    hasExplicitExamBoards,
    juniorExitPrep,
    subjects,
    subjectsByBoard,
    onboardingCompleted: raw?.onboardingCompleted === true,
  }
}

export function getLearnerJourneyFlags(profile: NormalizedLearnerProfile): LearnerJourneyFlags {
  if (profile.learningMode === "school") {
    if (profile.classLevel === "JSS 3") {
      const beceEnabled = profile.juniorExitPrep
      return {
        showMockExamsNav: beceEnabled,
        canAccessMockExamsRoute: beceEnabled,
        showClassWorkFeed: true,
        isExamOnlyTrack: false,
        isJss3JuniorTrack: true,
        eligibleMockBoards: [],
        routeGuardReason: beceEnabled ? "eligible" : "jss3_bece_pending",
      }
    }

    if (profile.classLevel === "SS 3") {
      if (profile.examBoards.length > 0) {
        return {
          showMockExamsNav: true,
          canAccessMockExamsRoute: true,
          showClassWorkFeed: true,
          isExamOnlyTrack: false,
          isJss3JuniorTrack: false,
          eligibleMockBoards: profile.examBoards,
          routeGuardReason: "eligible",
        }
      }
      return {
        showMockExamsNav: false,
        canAccessMockExamsRoute: false,
        showClassWorkFeed: true,
        isExamOnlyTrack: false,
        isJss3JuniorTrack: false,
        eligibleMockBoards: [],
        routeGuardReason: "ss3_no_exams_selected",
      }
    }

    return {
      showMockExamsNav: false,
      canAccessMockExamsRoute: false,
      showClassWorkFeed: true,
      isExamOnlyTrack: false,
      isJss3JuniorTrack: false,
      eligibleMockBoards: [],
      routeGuardReason: "class_not_eligible",
    }
  }

  if (profile.learningMode === "exam") {
    const boards = dedupeBoards([
      ...(isValidBoard(profile.examType) ? [profile.examType] : []),
      ...profile.examBoards,
    ])
    if (boards.length > 0) {
      return {
        showMockExamsNav: true,
        canAccessMockExamsRoute: true,
        showClassWorkFeed: false,
        isExamOnlyTrack: true,
        isJss3JuniorTrack: false,
        eligibleMockBoards: boards,
        routeGuardReason: "eligible",
      }
    }
    return {
      showMockExamsNav: false,
      canAccessMockExamsRoute: false,
      showClassWorkFeed: false,
      isExamOnlyTrack: false,
      isJss3JuniorTrack: false,
      eligibleMockBoards: [],
      routeGuardReason: "no_supported_exam_board",
    }
  }

  if (profile.examBoards.length > 0) {
    return {
      showMockExamsNav: true,
      canAccessMockExamsRoute: true,
      showClassWorkFeed: false,
      isExamOnlyTrack: true,
      isJss3JuniorTrack: false,
      eligibleMockBoards: profile.examBoards,
      routeGuardReason: "eligible",
    }
  }

  return {
    showMockExamsNav: false,
    canAccessMockExamsRoute: false,
    showClassWorkFeed: false,
    isExamOnlyTrack: false,
    isJss3JuniorTrack: false,
    eligibleMockBoards: [],
    routeGuardReason: "no_supported_exam_board",
  }
}

export function getSelectableSubjectsForPath(input: {
  learningMode: LearningMode | "" | null
  classLevel: ClassLevel | "" | null
  department: Department | "" | null
}): readonly string[] {
  if (input.learningMode === "exam") {
    return SENIOR_EXAM_SUBJECTS
  }
  if (input.learningMode === "school") {
    if (input.classLevel?.startsWith("JSS")) return JSS_SUBJECTS
    if (input.department) return SS_SUBJECTS_BY_DEPARTMENT[input.department]
    return SENIOR_EXAM_SUBJECTS
  }
  return SUBJECTS
}

export function getSavedSubjectLimit(input: {
  learningMode: LearningMode | "" | null
  examBoards: readonly MockExamBoard[]
  isPro: boolean
}): number {
  if (input.isPro) return Infinity
  if (input.learningMode === "exam" && input.examBoards.length === 1 && input.examBoards[0] === "JAMB") {
    return 4
  }
  return 9
}

export function validateLearnerSetup(
  draft: LearnerSetupDraft,
  options: { isPro?: boolean } = {},
): SetupValidationResult {
  if (!draft.learningMode || !["school", "exam", "self_learning"].includes(draft.learningMode)) {
    return { ok: false, field: "learningMode", message: "Pick what you are here for first." }
  }

  const cleanBoards = dedupeBoards(draft.examBoards)
  const cleanSubjects = dedupeStrings(draft.subjects)

  if (draft.learningMode === "school") {
    if (!draft.classLevel) {
      return { ok: false, field: "classLevel", message: "Choose your class first." }
    }
    if (draft.classLevel.startsWith("SS") && !draft.department) {
      return { ok: false, field: "department", message: "Choose your department first." }
    }
  }

  if (draft.learningMode === "exam") {
    const hasOther = draft.examType === "Other"
    if (!hasOther && cleanBoards.length === 0) {
      return { ok: false, field: "examBoards", message: "Pick at least one exam you are preparing for." }
    }
  }

  if (cleanSubjects.length === 0) {
    return { ok: false, field: "subjects", message: "Pick at least one subject to continue." }
  }

  const maxSubjects = getSavedSubjectLimit({
    learningMode: draft.learningMode,
    examBoards: cleanBoards,
    isPro: Boolean(options.isPro),
  })
  if (cleanSubjects.length > maxSubjects) {
    return {
      ok: false,
      field: "subjects",
      message: `You can save up to ${maxSubjects} subjects for this setup.`,
    }
  }

  if (draft.learningMode === "exam" && cleanBoards.includes("JAMB")) {
    if (!cleanSubjects.includes("English Language")) {
      return {
        ok: false,
        field: "subjects",
        message: "English Language (Use of English) is required for JAMB.",
      }
    }
    const electives = cleanSubjects.filter((item) => item !== "English Language")
    if (cleanBoards.length === 1 && electives.length !== 3) {
      return {
        ok: false,
        field: "subjects",
        message: "Pick English Language and 3 other subjects for JAMB.",
      }
    }
    if (cleanBoards.length > 1 && electives.length < 3) {
      return {
        ok: false,
        field: "subjects",
        message: "Pick English Language and at least 3 other subjects for JAMB.",
      }
    }
  }

  return { ok: true }
}

/**
 * Produces strictly learning-setup fields for profile saves.
 * Never includes XP, streak, completed lessons/quizzes, badges, or mock attempt history.
 */
export function buildLearnerProfilePatch(draft: LearnerSetupDraft) {
  const mode = draft.learningMode || null
  const isSchool = mode === "school"
  const isSS = Boolean(draft.classLevel?.startsWith("SS"))
  const isSS3 = isSchool && draft.classLevel === "SS 3"
  const isJSS3 = isSchool && draft.classLevel === "JSS 3"
  const isExam = mode === "exam"

  const rawBoards = dedupeBoards(draft.examBoards)
  const examBoards: MockExamBoard[] = isExam
    ? draft.examType === "Other"
      ? []
      : rawBoards
    : isSS3
      ? rawBoards.filter((board): board is "WAEC" | "NECO" => board === "WAEC" || board === "NECO")
      : []

  const examType: ExamType | null = isExam
    ? draft.examType === "Other"
      ? "Other"
      : examBoards[0] ?? null
    : null

  return {
    learningMode: mode,
    classLevel: isSchool ? draft.classLevel || null : null,
    department: isSchool && isSS ? draft.department || null : null,
    schoolName: isSchool && draft.schoolName.trim() !== "" ? draft.schoolName.trim().slice(0, 100) : null,
    examType,
    examBoards,
    juniorExitPrep: isJSS3 ? draft.juniorExitPrep === true : false,
    subjects: dedupeStrings(draft.subjects),
    studyEmailsEnabled: draft.studyEmailsEnabled,
  }
}

export const SETUP_DRAFT_STORAGE_KEY = "aerolearn-setup-draft-v1"
