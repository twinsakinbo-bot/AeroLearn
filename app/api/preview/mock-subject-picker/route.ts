import { NextRequest, NextResponse } from "next/server"

import {
  AlocMetadataCache,
  fetchSimulatedAlocCatalog,
  isAlocCatalogScenario,
} from "@/lib/aloc-catalog-adapter"
import { normalizeLearnerProfile } from "@/lib/learner-profile"
import {
  getPreviewPersona,
  isMockExamBoard,
  isMockPickerPreviewEnabled,
  matchSavedSubjectsForBoard,
  resolveMockEligibility,
  savedSubjectsForBoard,
  type SavedLearnerProfile,
} from "@/lib/mock-subject-matcher"

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow",
}

// Metadata-only cache shared within this isolated preview route process.
const previewCatalogCache = new AlocMetadataCache()

/**
 * Isolated synthetic preview endpoint for testing the mock subject picker and onboarding rules.
 *
 * - Disabled (404) on production deployments (`VERCEL_ENV === "production"`).
 * - Never imports database/Supabase modules or calls live provider endpoints.
 */
export async function POST(request: NextRequest) {
  if (!isMockPickerPreviewEnabled()) {
    return NextResponse.json({ error: "Not found" }, { status: 404, headers: NO_STORE_HEADERS })
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { error: "Request body must be a JSON object." },
      { status: 400, headers: NO_STORE_HEADERS },
    )
  }

  let profile: SavedLearnerProfile
  let personaSummary: { id: string; label: string; summary: string }

  if (body.customProfile && typeof body.customProfile === "object" && !Array.isArray(body.customProfile)) {
    const normalized = normalizeLearnerProfile(body.customProfile as Record<string, unknown>)
    profile = {
      learningMode: normalized.learningMode,
      classLevel: normalized.classLevel,
      examType: normalized.examType,
      examBoards: normalized.examBoards,
      hasExplicitExamBoards: normalized.hasExplicitExamBoards,
      juniorExitPrep: normalized.juniorExitPrep,
      subjects: normalized.subjects.slice(0, 20),
      subjectsByBoard: normalized.subjectsByBoard,
    }
    personaSummary = {
      id: "custom-preview",
      label: "Custom preview profile",
      summary: "Synthetic profile entered in preview controls.",
    }
  } else {
    const persona = getPreviewPersona(body.personaId)
    if (!persona) {
      return NextResponse.json(
        { error: "Unknown sample student." },
        { status: 400, headers: NO_STORE_HEADERS },
      )
    }
    profile = persona.profile
    personaSummary = {
      id: persona.id,
      label: persona.label,
      summary: persona.summary,
    }
  }

  const scenario = body.scenario === undefined ? "default" : body.scenario
  if (!isAlocCatalogScenario(scenario)) {
    return NextResponse.json(
      { error: "Unknown availability check scenario." },
      { status: 400, headers: NO_STORE_HEADERS },
    )
  }

  if (body.board !== undefined && !isMockExamBoard(body.board)) {
    return NextResponse.json(
      { error: "Unsupported exam board." },
      { status: 400, headers: NO_STORE_HEADERS },
    )
  }

  const bypassCache = body.bypassCache === true
  const eligibility = resolveMockEligibility(profile)

  if (!eligibility.eligible) {
    return NextResponse.json(
      {
        persona: personaSummary,
        scenario,
        eligibility,
        activeBoard: null,
        match: null,
        savedSubjects: profile.subjects,
        mockAttemptsConsumed: 0,
        providerCreditsUsed: 0,
        savedChoicesMutated: false,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    )
  }

  const activeBoard =
    body.board && eligibility.eligibleBoards.includes(body.board)
      ? body.board
      : eligibility.eligibleBoards[0]

  const savedSubjects = savedSubjectsForBoard(profile, activeBoard)
  const catalog = fetchSimulatedAlocCatalog({
    scenario,
    cache: previewCatalogCache,
    bypassCache,
  })
  const match = matchSavedSubjectsForBoard({
    board: activeBoard,
    savedSubjects,
    catalog,
  })

  return NextResponse.json(
    {
      persona: personaSummary,
      scenario,
      eligibility,
      activeBoard,
      match,
      savedSubjects,
      mockAttemptsConsumed: 0,
      providerCreditsUsed: 0,
      savedChoicesMutated: false,
    },
    { status: 200, headers: NO_STORE_HEADERS },
  )
}
