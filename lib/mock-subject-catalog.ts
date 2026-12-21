export type MockExamBoard = "JAMB" | "WAEC" | "NECO"

export const MOCK_EXAM_BOARDS: readonly MockExamBoard[] = ["JAMB", "WAEC", "NECO"] as const

export type AlocExamType = "jamb" | "waec" | "neco"

export interface JambBoardSpec {
  board: "JAMB"
  label: string
  alocExamType: "jamb"
  presetId: "jamb_utme_180"
  durationMinutes: 120
  compulsorySlug: "english"
  compulsoryQuestions: 60
  electiveCount: 3
  electiveQuestions: 40
  totalQuestions: 180
  objectiveOnly: true
  formatSummary: string
}

export interface WaecBoardSpec {
  board: "WAEC"
  label: string
  alocExamType: "waec"
  presetId: "waec_standard_50"
  durationMinutes: 60
  questionsPerSubject: 50
  objectiveOnly: true
  formatSummary: string
}

export interface NecoBoardSpec {
  board: "NECO"
  label: string
  alocExamType: "neco"
  presetId: null
  durationMinutes: null
  questionsPerSubject: null
  objectiveOnly: true
  formatSummary: string
}

export type MockBoardSpec = JambBoardSpec | WaecBoardSpec | NecoBoardSpec

export const BOARD_SPECS: Readonly<Record<MockExamBoard, MockBoardSpec>> = {
  JAMB: {
    board: "JAMB",
    label: "JAMB (UTME)",
    alocExamType: "jamb",
    presetId: "jamb_utme_180",
    durationMinutes: 120,
    compulsorySlug: "english",
    compulsoryQuestions: 60,
    electiveCount: 3,
    electiveQuestions: 40,
    totalQuestions: 180,
    objectiveOnly: true,
    formatSummary: "Use of English (60) + 3 electives (40 each) · 180 questions · 120 mins",
  },
  WAEC: {
    board: "WAEC",
    label: "WAEC (WASSCE Objective)",
    alocExamType: "waec",
    presetId: "waec_standard_50",
    durationMinutes: 60,
    questionsPerSubject: 50,
    objectiveOnly: true,
    formatSummary: "50 objective questions per subject · Theory and practicals are separate",
  },
  NECO: {
    board: "NECO",
    label: "NECO (SSCE)",
    alocExamType: "neco",
    presetId: null,
    durationMinutes: null,
    questionsPerSubject: null,
    objectiveOnly: true,
    formatSummary: "NECO full mocks are not available yet. We're working to add them — your saved subjects stay safe.",
  },
}

export const ALOC_SUBJECT_LABELS: Readonly<Record<string, string>> = {
  english: "English Language",
  mathematics: "Mathematics",
  biology: "Biology",
  chemistry: "Chemistry",
  physics: "Physics",
  economics: "Economics",
  commerce: "Commerce",
  accounting: "Accounting",
  government: "Government",
  history: "History",
  geography: "Geography",
  literature: "Literature-in-English",
  crk: "Christian Religious Studies",
  irk: "Islamic Religious Studies",
  civiceducation: "Civic Education",
}

const AMBIGUOUS_RELIGIOUS_KEYS = new Set([
  "crs / irk",
  "crs/irk",
  "crk / irk",
  "crk/irk",
  "crs / irs",
  "crs/irs",
  "crk / irs",
  "crk/irs",
  "christian / islamic religious studies",
  "religious studies",
])

const ALOC_ALIAS_MAP: Readonly<Record<string, string>> = {
  english: "english",
  "english language": "english",
  "use of english": "english",

  mathematics: "mathematics",
  maths: "mathematics",
  math: "mathematics",

  biology: "biology",
  chemistry: "chemistry",
  physics: "physics",
  economics: "economics",
  commerce: "commerce",

  accounting: "accounting",
  "financial accounting": "accounting",
  "principles of accounts": "accounting",

  government: "government",
  history: "history",
  geography: "geography",

  literature: "literature",
  "literature in english": "literature",
  "literature-in-english": "literature",

  crk: "crk",
  crs: "crk",
  "christian religious studies": "crk",
  "christian religious knowledge": "crk",

  irk: "irk",
  irs: "irk",
  "islamic religious studies": "irk",
  "islamic religious knowledge": "irk",

  civiceducation: "civiceducation",
  "civic education": "civiceducation",
}

export type SubjectMappingResult =
  | { kind: "mapped"; slug: string; canonicalLabel: string }
  | { kind: "ambiguous"; reason: string }
  | { kind: "unmapped" }

function normalizeSubjectKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s*\/\s*/g, " / ")
    .replace(/\s+/g, " ")
}

/**
 * Maps a student's saved AeroLearn subject label to a verified ALOC catalog slug.
 * Never guesses ambiguous combined labels (e.g. "CRS / IRK") or substitutes another subject.
 */
export function mapSavedSubjectToAlocSlug(savedName: string): SubjectMappingResult {
  if (typeof savedName !== "string") return { kind: "unmapped" }
  const normalized = normalizeSubjectKey(savedName)
  if (!normalized) return { kind: "unmapped" }

  if (AMBIGUOUS_RELIGIOUS_KEYS.has(normalized)) {
    return {
      kind: "ambiguous",
      reason:
        "This subject is not available as combined CRS / IRK yet. Pick Christian Religious Studies or Islamic Religious Studies in Settings, or wait while we add it.",
    }
  }

  const slug = ALOC_ALIAS_MAP[normalized] ?? ALOC_ALIAS_MAP[normalized.replace(/-/g, " ")]
  if (!slug) {
    return { kind: "unmapped" }
  }

  return {
    kind: "mapped",
    slug,
    canonicalLabel: ALOC_SUBJECT_LABELS[slug] ?? savedName.trim(),
  }
}

export function requiredQuestionCountForSubject(board: MockExamBoard, slug: string): number | null {
  const spec = BOARD_SPECS[board]
  if (spec.board === "JAMB") {
    return slug === spec.compulsorySlug ? spec.compulsoryQuestions : spec.electiveQuestions
  }
  if (spec.board === "WAEC") {
    return spec.questionsPerSubject
  }
  return null
}
