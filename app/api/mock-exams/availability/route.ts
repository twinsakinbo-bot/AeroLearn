import { NextRequest, NextResponse } from "next/server"

import { requireUser } from "@/lib/api-auth"
import { getAdminDb } from "@/lib/db-admin"
import { fetchSimulatedAlocCatalog, type AlocCatalogFetchResult } from "@/lib/aloc-catalog-adapter"
import { normalizeLearnerProfile } from "@/lib/learner-profile"
import { buildLiveBankCatalogResult } from "@/lib/live-question-bank"
import {
  isMockExamBoard,
  matchSavedSubjectsForBoard,
  resolveMockEligibility,
  savedSubjectsForBoard,
  type SavedLearnerProfile,
} from "@/lib/mock-subject-matcher"
import type { MockExamBoard } from "@/lib/mock-subject-catalog"
import { isSupabaseAdminConfigured } from "@/lib/supabase/admin"
import { fetchPracticeQuestionRowsForBoard } from "@/lib/supabase/mock-sitting-repo"

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
}

function toSavedProfile(data: Record<string, unknown> | undefined): SavedLearnerProfile {
  const normalized = normalizeLearnerProfile(data)
  return {
    learningMode: normalized.learningMode,
    classLevel: normalized.classLevel,
    examType: normalized.examType,
    examBoards: normalized.examBoards,
    hasExplicitExamBoards: normalized.hasExplicitExamBoards,
    juniorExitPrep: normalized.juniorExitPrep,
    subjects: normalized.subjects,
    subjectsByBoard: normalized.subjectsByBoard,
  }
}

/**
 * Read-only mock subject availability check for a signed-in learner.
 *
 * Uses live imported `practice_questions` from Supabase when present for the
 * selected board, falling back to the simulated metadata catalog when the bank
 * is empty:
 * - Zero outbound provider calls or credentials
 * - Zero database writes (never changes saved subjects or consumes mock attempts)
 */
export async function POST(request: NextRequest) {
  const gate = await requireUser(request)
  if (!gate.ok) return gate.response

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown> | null
  const requestedBoard = body && typeof body === "object" ? body.board : undefined

  if (requestedBoard !== undefined && !isMockExamBoard(requestedBoard)) {
    return NextResponse.json(
      { error: "Unsupported exam board." },
      { status: 400, headers: NO_STORE_HEADERS },
    )
  }

  let rawProfile: Record<string, unknown> | undefined
  try {
    const snap = await getAdminDb().collection("users").doc(gate.uid).get()
    rawProfile = snap.exists ? (snap.data() as Record<string, unknown> | undefined) : undefined
  } catch {
    return NextResponse.json(
      { error: "Could not read your saved subjects right now. Try again shortly." },
      { status: 503, headers: NO_STORE_HEADERS },
    )
  }

  const profile = toSavedProfile(rawProfile)
  const eligibility = resolveMockEligibility(profile)

  if (!eligibility.eligible) {
    return NextResponse.json(
      {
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

  const activeBoard: MockExamBoard =
    requestedBoard && eligibility.eligibleBoards.includes(requestedBoard)
      ? requestedBoard
      : eligibility.eligibleBoards[0]

  const savedSubjects = savedSubjectsForBoard(profile, activeBoard)

  let catalog: AlocCatalogFetchResult = fetchSimulatedAlocCatalog({ scenario: "default" })
  if (isSupabaseAdminConfigured()) {
    try {
      const rows = await fetchPracticeQuestionRowsForBoard(activeBoard)
      if (rows.length > 0) {
        const live = buildLiveBankCatalogResult({ rows, board: activeBoard })
        if (live.entries.length > 0) catalog = live
      }
    } catch {
      // Keep simulated metadata fallback if live bank probe fails transiently.
    }
  }

  const match = matchSavedSubjectsForBoard({
    board: activeBoard,
    savedSubjects,
    catalog,
  })

  return NextResponse.json(
    {
      eligibility,
      activeBoard,
      match,
      savedSubjects,
      catalogSource: catalog.ok ? catalog.source : "simulated",
      mockAttemptsConsumed: 0,
      providerCreditsUsed: 0,
      savedChoicesMutated: false,
    },
    { status: 200, headers: NO_STORE_HEADERS },
  )
}
