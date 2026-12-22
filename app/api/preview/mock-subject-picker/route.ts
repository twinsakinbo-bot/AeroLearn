import { NextRequest, NextResponse } from "next/server"

import {
  AlocMetadataCache,
  fetchSimulatedAlocCatalog,
  isAlocCatalogScenario,
} from "@/lib/aloc-catalog-adapter"
import {
  getPreviewPersona,
  isMockExamBoard,
  isMockPickerPreviewEnabled,
  matchSavedSubjectsForBoard,
  resolveMockEligibility,
  savedSubjectsForBoard,
} from "@/lib/mock-subject-matcher"

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow",
}

// Metadata-only cache shared within this isolated preview route process.
const previewCatalogCache = new AlocMetadataCache()

/**
 * Isolated synthetic preview endpoint for testing the mock subject picker.
 *
 * - Disabled (404) on production deployments (`VERCEL_ENV === "production"`).
 * - Never imports database/Supabase modules or calls live ALOC endpoints.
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

  const persona = getPreviewPersona(body.personaId)
  if (!persona) {
    return NextResponse.json(
      { error: "Unknown synthetic preview persona." },
      { status: 400, headers: NO_STORE_HEADERS },
    )
  }

  const scenario = body.scenario === undefined ? "default" : body.scenario
  if (!isAlocCatalogScenario(scenario)) {
    return NextResponse.json(
      { error: "Unknown simulated ALOC catalog scenario." },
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
  const eligibility = resolveMockEligibility(persona.profile)

  if (!eligibility.eligible) {
    return NextResponse.json(
      {
        persona: {
          id: persona.id,
          label: persona.label,
          summary: persona.summary,
        },
        scenario,
        eligibility,
        activeBoard: null,
        match: null,
        savedSubjects: persona.profile.subjects,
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

  const savedSubjects = savedSubjectsForBoard(persona.profile, activeBoard)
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
      persona: {
        id: persona.id,
        label: persona.label,
        summary: persona.summary,
      },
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
