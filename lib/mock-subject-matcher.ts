import type { AlocCatalogFetchResult } from "./aloc-catalog-adapter"
import {
  BOARD_SPECS,
  MOCK_EXAM_BOARDS,
  mapSavedSubjectToAlocSlug,
  requiredQuestionCountForSubject,
  type MockExamBoard,
} from "./mock-subject-catalog"

export interface SavedLearnerProfile {
  readonly learningMode: "school" | "exam" | "self_learning" | null
  readonly classLevel: string | null
  readonly examType: "JAMB" | "WAEC" | "NECO" | "Other" | null
  readonly examBoards?: readonly MockExamBoard[]
  readonly subjects: readonly string[]
  readonly subjectsByBoard?: Partial<Record<MockExamBoard, readonly string[]>>
}

export type MockEligibility =
  | {
      eligible: true
      eligibleBoards: readonly MockExamBoard[]
      note?: string
    }
  | {
      eligible: false
      reason: "class_not_eligible" | "jss3_bece_pending" | "no_supported_exam_board"
      eligibleBoards: readonly []
      title: string
      detail: string
    }

export type SubjectAvailabilityStatus = "available" | "unavailable" | "unverified"

export type SubjectUnavailableReason =
  | "no_board_preset"
  | "ambiguous_subject"
  | "unmapped_subject"
  | "not_listed"
  | "insufficient_inventory"
  | null

export interface MatchedSubjectItem {
  readonly savedName: string
  readonly alocSlug: string | null
  readonly canonicalLabel: string | null
  readonly isCompulsory: boolean
  readonly status: SubjectAvailabilityStatus
  readonly statusLabel: "Available" | "Unavailable" | "Couldn't check"
  readonly unavailableReason: SubjectUnavailableReason
  readonly selectableForMock: boolean
  readonly questionCount: number | null
  readonly requiredQuestions: number | null
  readonly yearsAvailable: readonly number[]
  readonly detail: string
}

export interface BoardAvailabilityMatch {
  readonly board: MockExamBoard
  readonly boardLabel: string
  readonly presetId: string | null
  readonly formatSummary: string
  readonly catalogState: "checked" | "lookup_failed"
  readonly catalogError: string | null
  readonly errorCode: "timeout" | "upstream_5xx" | "rate_limited" | null
  readonly fetchedAt: string | null
  readonly fromCache: boolean
  readonly providerCreditsUsed: 0
  readonly mockAttemptsConsumed: 0
  readonly savedChoicesMutated: false
  readonly items: readonly MatchedSubjectItem[]
  readonly counts: {
    readonly totalSaved: number
    readonly available: number
    readonly unavailable: number
    readonly unverified: number
  }
  readonly hasSavedCompulsoryEnglish: boolean
}

export type SittingEvaluation =
  | {
      ready: true
      board: MockExamBoard
      presetId: "jamb_utme_180" | "waec_standard_50"
      totalQuestions: number
      durationMinutes: number
      objectiveOnly: true
      sections: readonly { savedName: string; alocSlug: string; count: number; isCompulsory: boolean }[]
      blockingReason: null
      mockAttemptsConsumed: 0
      providerCreditsUsed: 0
    }
  | {
      ready: false
      board: MockExamBoard
      presetId: string | null
      totalQuestions: null
      durationMinutes: null
      objectiveOnly: true
      sections: readonly []
      blockingReason: string
      mockAttemptsConsumed: 0
      providerCreditsUsed: 0
    }

function dedupeBoards(boards: readonly MockExamBoard[]): MockExamBoard[] {
  const seen = new Set<MockExamBoard>()
  const result: MockExamBoard[] = []
  for (const board of boards) {
    if ((MOCK_EXAM_BOARDS as readonly string[]).includes(board) && !seen.has(board)) {
      seen.add(board)
      result.push(board)
    }
  }
  return result
}

function normalizeClassLevel(value: string | null | undefined): string {
  return typeof value === "string" ? value.trim().toUpperCase().replace(/\s+/g, "") : ""
}

export function isMockExamBoard(value: unknown): value is MockExamBoard {
  return typeof value === "string" && (MOCK_EXAM_BOARDS as readonly string[]).includes(value)
}

export function resolveMockEligibility(profile: SavedLearnerProfile): MockEligibility {
  const explicitBoards = dedupeBoards(profile.examBoards ?? [])

  if (profile.learningMode === "school") {
    const normalizedClass = normalizeClassLevel(profile.classLevel)
    if (normalizedClass === "JSS3") {
      return {
        eligible: false,
        reason: "jss3_bece_pending",
        eligibleBoards: [],
        title: "Junior exit mocks aren't ready yet",
        detail:
          "JSS 3 students are never routed into senior WAEC, NECO, or JAMB mock exams. Keep revising with JSS 3 class lessons and practice while BECE support is verified.",
      }
    }
    if (normalizedClass === "SS3") {
      const boards = explicitBoards.length > 0 ? explicitBoards : (["WAEC", "NECO"] as const)
      return {
        eligible: true,
        eligibleBoards: boards,
        note: "Your SS 3 class lessons remain active alongside exam availability checks.",
      }
    }
    return {
      eligible: false,
      reason: "class_not_eligible",
      eligibleBoards: [],
      title: "Timed mock exams open for exit classes",
      detail: `${profile.classLevel ? `${profile.classLevel} students` : "School-class learners in JSS 1–SS 2"} focus on class lessons and topic practice. Senior mock exams stay hidden until SS 3 or exam-prep mode.`,
    }
  }

  if (profile.learningMode === "exam") {
    const combined: MockExamBoard[] = []
    if (isMockExamBoard(profile.examType)) {
      combined.push(profile.examType)
    }
    combined.push(...explicitBoards)
    const boards = dedupeBoards(combined)
    if (boards.length > 0) {
      return {
        eligible: true,
        eligibleBoards: boards,
      }
    }
    return {
      eligible: false,
      reason: "no_supported_exam_board",
      eligibleBoards: [],
      title: "No supported mock exam board selected",
      detail:
        "Choose JAMB, WAEC, or NECO in Settings to check mock subject availability. Your saved subjects stay untouched.",
    }
  }

  if (explicitBoards.length > 0) {
    return {
      eligible: true,
      eligibleBoards: explicitBoards,
    }
  }

  return {
    eligible: false,
    reason: "no_supported_exam_board",
    eligibleBoards: [],
    title: "Select an exam track to check mock availability",
    detail:
      "Self-paced learners don't have a mock exam board selected yet. Add JAMB, WAEC, or NECO in Settings if you want to check timed mock readiness.",
  }
}

function dedupeSavedNamesPreserveOrder(names: readonly string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of names) {
    if (typeof raw !== "string") continue
    const trimmed = raw.trim()
    if (!trimmed || seen.has(trimmed)) continue
    seen.add(trimmed)
    result.push(trimmed)
  }
  return result
}

/**
 * Pure matcher: compares a student's saved subject names against a catalog snapshot.
 * Never mutates `savedSubjects`, never substitutes missing subjects, and always reports 0 attempts used.
 */
export function matchSavedSubjectsForBoard(input: {
  board: MockExamBoard
  savedSubjects: readonly string[]
  catalog: AlocCatalogFetchResult
}): BoardAvailabilityMatch {
  const { board, savedSubjects, catalog } = input
  const spec = BOARD_SPECS[board]
  const orderedSaved = dedupeSavedNamesPreserveOrder(savedSubjects)

  const entryMap = new Map<string, { questionCount: number; yearsAvailable: readonly number[] }>()
  if (catalog.ok) {
    for (const item of catalog.entries) {
      if (item.examType === spec.alocExamType) {
        entryMap.set(item.subjectSlug, {
          questionCount: item.questionCount,
          yearsAvailable: item.yearsAvailable,
        })
      }
    }
  }

  const items: MatchedSubjectItem[] = orderedSaved.map((savedName) => {
    const mapping = mapSavedSubjectToAlocSlug(savedName)
    const isCompulsory = spec.board === "JAMB" && mapping.kind === "mapped" && mapping.slug === spec.compulsorySlug

    if (!catalog.ok) {
      return {
        savedName,
        alocSlug: mapping.kind === "mapped" ? mapping.slug : null,
        canonicalLabel: mapping.kind === "mapped" ? mapping.canonicalLabel : null,
        isCompulsory,
        status: "unverified",
        statusLabel: "Couldn't check",
        unavailableReason: null,
        selectableForMock: false,
        questionCount: null,
        requiredQuestions:
          mapping.kind === "mapped" ? requiredQuestionCountForSubject(board, mapping.slug) : null,
        yearsAvailable: [],
        detail: "Couldn't verify availability right now. Retry when ready — your saved choice is unchanged.",
      }
    }

    if (spec.presetId === null) {
      const bankMeta = mapping.kind === "mapped" ? entryMap.get(mapping.slug) : undefined
      const detail = bankMeta
        ? `Listed in simulated ALOC NECO bank (${bankMeta.questionCount} items), but no full timed NECO mock preset is verified yet.`
        : "Not listed in simulated ALOC NECO catalog, and no full timed NECO mock preset is verified yet."
      return {
        savedName,
        alocSlug: mapping.kind === "mapped" ? mapping.slug : null,
        canonicalLabel: mapping.kind === "mapped" ? mapping.canonicalLabel : null,
        isCompulsory: false,
        status: "unavailable",
        statusLabel: "Unavailable",
        unavailableReason: "no_board_preset",
        selectableForMock: false,
        questionCount: bankMeta?.questionCount ?? null,
        requiredQuestions: null,
        yearsAvailable: bankMeta?.yearsAvailable ?? [],
        detail,
      }
    }

    if (mapping.kind === "ambiguous") {
      return {
        savedName,
        alocSlug: null,
        canonicalLabel: null,
        isCompulsory: false,
        status: "unavailable",
        statusLabel: "Unavailable",
        unavailableReason: "ambiguous_subject",
        selectableForMock: false,
        questionCount: null,
        requiredQuestions: null,
        yearsAvailable: [],
        detail: mapping.reason,
      }
    }

    if (mapping.kind === "unmapped") {
      return {
        savedName,
        alocSlug: null,
        canonicalLabel: null,
        isCompulsory: false,
        status: "unavailable",
        statusLabel: "Unavailable",
        unavailableReason: "unmapped_subject",
        selectableForMock: false,
        questionCount: null,
        requiredQuestions: null,
        yearsAvailable: [],
        detail: `No matching ${spec.board} ALOC subject mapping exists yet. Your saved choice is kept for study and practice.`,
      }
    }

    const requiredQuestions = requiredQuestionCountForSubject(board, mapping.slug)
    const bankMeta = entryMap.get(mapping.slug)
    if (!bankMeta) {
      return {
        savedName,
        alocSlug: mapping.slug,
        canonicalLabel: mapping.canonicalLabel,
        isCompulsory,
        status: "unavailable",
        statusLabel: "Unavailable",
        unavailableReason: "not_listed",
        selectableForMock: false,
        questionCount: null,
        requiredQuestions,
        yearsAvailable: [],
        detail: `Not listed in the simulated ALOC ${spec.board} catalog. AeroLearn won't substitute another subject.`,
      }
    }

    if (requiredQuestions !== null && bankMeta.questionCount < requiredQuestions) {
      return {
        savedName,
        alocSlug: mapping.slug,
        canonicalLabel: mapping.canonicalLabel,
        isCompulsory,
        status: "unavailable",
        statusLabel: "Unavailable",
        unavailableReason: "insufficient_inventory",
        selectableForMock: false,
        questionCount: bankMeta.questionCount,
        requiredQuestions,
        yearsAvailable: bankMeta.yearsAvailable,
        detail: `Only ${bankMeta.questionCount} of ${requiredQuestions} ${spec.board} objective questions listed — AeroLearn won't pad or substitute another subject.`,
      }
    }

    const yearsText =
      bankMeta.yearsAvailable.length > 0
        ? ` (${bankMeta.yearsAvailable[0]}–${bankMeta.yearsAvailable[bankMeta.yearsAvailable.length - 1]})`
        : ""
    return {
      savedName,
      alocSlug: mapping.slug,
      canonicalLabel: mapping.canonicalLabel,
      isCompulsory,
      status: "available",
      statusLabel: "Available",
      unavailableReason: null,
      selectableForMock: true,
      questionCount: bankMeta.questionCount,
      requiredQuestions,
      yearsAvailable: bankMeta.yearsAvailable,
      detail: `${bankMeta.questionCount} ${spec.board} objective questions listed${yearsText}. Ready for ${spec.presetId} (${requiredQuestions} Q).`,
    }
  })

  const available = items.filter((item) => item.status === "available").length
  const unavailable = items.filter((item) => item.status === "unavailable").length
  const unverified = items.filter((item) => item.status === "unverified").length
  const hasSavedCompulsoryEnglish =
    spec.board === "JAMB" && items.some((item) => item.isCompulsory)

  return {
    board,
    boardLabel: spec.label,
    presetId: spec.presetId,
    formatSummary: spec.formatSummary,
    catalogState: catalog.ok ? "checked" : "lookup_failed",
    catalogError: catalog.ok ? null : catalog.message,
    errorCode: catalog.ok ? null : catalog.errorCode,
    fetchedAt: catalog.ok ? catalog.fetchedAt : null,
    fromCache: catalog.ok ? catalog.fromCache : false,
    providerCreditsUsed: 0,
    mockAttemptsConsumed: 0,
    savedChoicesMutated: false,
    items,
    counts: {
      totalSaved: items.length,
      available,
      unavailable,
      unverified,
    },
    hasSavedCompulsoryEnglish,
  }
}

export function defaultSelectedForBoard(match: BoardAvailabilityMatch): string[] {
  if (match.catalogState !== "checked") return []
  if (match.board === "NECO") return []

  if (match.board === "JAMB") {
    const selected: string[] = []
    const english = match.items.find((item) => item.isCompulsory && item.selectableForMock)
    if (english) selected.push(english.savedName)
    for (const item of match.items) {
      if (item.isCompulsory || !item.selectableForMock) continue
      if (selected.length >= (english ? 4 : 3)) break
      selected.push(item.savedName)
    }
    return selected
  }

  const firstWaec = match.items.find((item) => item.selectableForMock)
  return firstWaec ? [firstWaec.savedName] : []
}

export function evaluateSittingSelection(input: {
  match: BoardAvailabilityMatch
  selectedSavedNames: readonly string[]
}): SittingEvaluation {
  const { match, selectedSavedNames } = input
  const spec = BOARD_SPECS[match.board]

  if (match.catalogState !== "checked") {
    return {
      ready: false,
      board: match.board,
      presetId: spec.presetId,
      totalQuestions: null,
      durationMinutes: null,
      objectiveOnly: true,
      sections: [],
      blockingReason: "Availability couldn't be checked yet. Retry the lookup before verifying a mock sitting.",
      mockAttemptsConsumed: 0,
      providerCreditsUsed: 0,
    }
  }

  if (spec.board === "NECO") {
    return {
      ready: false,
      board: "NECO",
      presetId: null,
      totalQuestions: null,
      durationMinutes: null,
      objectiveOnly: true,
      sections: [],
      blockingReason: "NECO full timed mock preset is not verified yet.",
      mockAttemptsConsumed: 0,
      providerCreditsUsed: 0,
    }
  }

  const byName = new Map(match.items.map((item) => [item.savedName, item]))
  const selectedValid: MatchedSubjectItem[] = []
  const seenSlugs = new Set<string>()
  for (const name of selectedSavedNames) {
    const item = byName.get(name)
    if (!item || !item.selectableForMock || !item.alocSlug) continue
    if (seenSlugs.has(item.alocSlug)) continue
    seenSlugs.add(item.alocSlug)
    selectedValid.push(item)
  }

  if (spec.board === "JAMB") {
    const english = selectedValid.find((item) => item.isCompulsory)
    if (!match.hasSavedCompulsoryEnglish) {
      return {
        ready: false,
        board: "JAMB",
        presetId: spec.presetId,
        totalQuestions: null,
        durationMinutes: null,
        objectiveOnly: true,
        sections: [],
        blockingReason:
          "Use of English is compulsory for a full 180-question JAMB mock, and it isn't in your saved subjects. Add it in Settings — AeroLearn won't silently inject it.",
        mockAttemptsConsumed: 0,
        providerCreditsUsed: 0,
      }
    }
    if (!english) {
      return {
        ready: false,
        board: "JAMB",
        presetId: spec.presetId,
        totalQuestions: null,
        durationMinutes: null,
        objectiveOnly: true,
        sections: [],
        blockingReason: "Use of English must be available and included for a full 180-question JAMB mock.",
        mockAttemptsConsumed: 0,
        providerCreditsUsed: 0,
      }
    }

    const electives = selectedValid.filter((item) => !item.isCompulsory)
    if (electives.length !== spec.electiveCount) {
      const remaining = spec.electiveCount - electives.length
      return {
        ready: false,
        board: "JAMB",
        presetId: spec.presetId,
        totalQuestions: null,
        durationMinutes: null,
        objectiveOnly: true,
        sections: [],
        blockingReason:
          remaining > 0
            ? `Choose ${remaining} more available elective${remaining === 1 ? "" : "s"} alongside Use of English (3 required). AeroLearn won't substitute unavailable subjects.`
            : "JAMB uses exactly 3 distinct electives plus Use of English.",
        mockAttemptsConsumed: 0,
        providerCreditsUsed: 0,
      }
    }

    return {
      ready: true,
      board: "JAMB",
      presetId: spec.presetId,
      totalQuestions: spec.totalQuestions,
      durationMinutes: spec.durationMinutes,
      objectiveOnly: true,
      sections: [
        {
          savedName: english.savedName,
          alocSlug: english.alocSlug!,
          count: spec.compulsoryQuestions,
          isCompulsory: true,
        },
        ...electives.map((item) => ({
          savedName: item.savedName,
          alocSlug: item.alocSlug!,
          count: spec.electiveQuestions,
          isCompulsory: false,
        })),
      ],
      blockingReason: null,
      mockAttemptsConsumed: 0,
      providerCreditsUsed: 0,
    }
  }

  // WAEC objective paper: 1 available subject per sitting (waec_standard_50)
  if (selectedValid.length !== 1) {
    return {
      ready: false,
      board: "WAEC",
      presetId: spec.presetId,
      totalQuestions: null,
      durationMinutes: null,
      objectiveOnly: true,
      sections: [],
      blockingReason:
        selectedValid.length === 0
          ? "Select 1 available WAEC subject to verify a 50-question objective sitting."
          : "Choose 1 WAEC subject per 50-question objective sitting.",
      mockAttemptsConsumed: 0,
      providerCreditsUsed: 0,
    }
  }

  const chosen = selectedValid[0]
  return {
    ready: true,
    board: "WAEC",
    presetId: spec.presetId,
    totalQuestions: spec.questionsPerSubject,
    durationMinutes: spec.durationMinutes,
    objectiveOnly: true,
    sections: [
      {
        savedName: chosen.savedName,
        alocSlug: chosen.alocSlug!,
        count: spec.questionsPerSubject,
        isCompulsory: false,
      },
    ],
    blockingReason: null,
    mockAttemptsConsumed: 0,
    providerCreditsUsed: 0,
  }
}

export function isMockPickerPreviewEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.VERCEL_ENV === "production") return false
  if (env.VERCEL_ENV === "preview") return true
  if (env.NODE_ENV === "development") return true
  return env.AEROLEARN_MOCK_PICKER_PREVIEW === "1"
}

export interface PreviewPersona {
  readonly id: string
  readonly label: string
  readonly summary: string
  readonly profile: SavedLearnerProfile
}

export const PREVIEW_PERSONAS: readonly PreviewPersona[] = Object.freeze([
  {
    id: "jamb-science-mixed",
    label: "JAMB Science — Mixed",
    summary: "6 saved subjects: 4 ready for jamb_utme_180, 2 unmapped (Further Maths, Computer Science).",
    profile: {
      learningMode: "exam",
      classLevel: null,
      examType: "JAMB",
      examBoards: ["JAMB"],
      subjects: [
        "English Language",
        "Mathematics",
        "Physics",
        "Chemistry",
        "Further Mathematics",
        "Computer Science",
      ],
    },
  },
  {
    id: "jamb-commercial-shortfall",
    label: "JAMB Commercial — Shortfall",
    summary: "Only 2 electives pass inventory (Accounting has 32/40, CRS / IRK is ambiguous) — blocks without substitution.",
    profile: {
      learningMode: "exam",
      classLevel: null,
      examType: "JAMB",
      examBoards: ["JAMB"],
      subjects: [
        "English Language",
        "Economics",
        "Commerce",
        "Accounting",
        "CRS / IRK",
      ],
    },
  },
  {
    id: "ss3-waec-neco",
    label: "SS 3 Dual — WAEC & NECO",
    summary: "WAEC Maths has 41/50 items (unavailable); NECO lists counts honestly with no verified preset yet.",
    profile: {
      learningMode: "school",
      classLevel: "SS 3",
      examType: null,
      examBoards: ["WAEC", "NECO"],
      subjects: [
        "English Language",
        "Mathematics",
        "Biology",
        "Civic Education",
        "Agricultural Science",
      ],
    },
  },
  {
    id: "waec-only-science",
    label: "WAEC-Only — Science",
    summary: "Sees only WAEC (no unrelated JAMB or NECO tabs). Mathematics flags 41/50 shortfall.",
    profile: {
      learningMode: "exam",
      classLevel: null,
      examType: "WAEC",
      examBoards: ["WAEC"],
      subjects: [
        "English Language",
        "Mathematics",
        "Physics",
        "Chemistry",
        "Yoruba",
      ],
    },
  },
  {
    id: "neco-only",
    label: "NECO-Only — Guarded",
    summary: "Shows bank metadata for Civic Education, Commerce & Government while blocking unverified full mocks.",
    profile: {
      learningMode: "exam",
      classLevel: null,
      examType: "NECO",
      examBoards: ["NECO"],
      subjects: [
        "Civic Education",
        "Commerce",
        "Government",
        "English Language",
      ],
    },
  },
  {
    id: "jss3-guarded",
    label: "JSS 3 — Guarded",
    summary: "School learner in JSS 3 is never routed into senior WAEC, NECO, or JAMB mock exams.",
    profile: {
      learningMode: "school",
      classLevel: "JSS 3",
      examType: null,
      examBoards: [],
      subjects: [
        "English Language",
        "Mathematics",
        "Basic Science",
        "Basic Technology",
        "Social Studies",
      ],
    },
  },
])

export function getPreviewPersona(id: unknown): PreviewPersona | null {
  if (typeof id !== "string") return null
  return PREVIEW_PERSONAS.find((persona) => persona.id === id) ?? null
}

export function savedSubjectsForBoard(profile: SavedLearnerProfile, board: MockExamBoard): readonly string[] {
  const boardSpecific = profile.subjectsByBoard?.[board]
  if (Array.isArray(boardSpecific) && boardSpecific.length > 0) {
    return boardSpecific
  }
  return Array.isArray(profile.subjects) ? profile.subjects : []
}
