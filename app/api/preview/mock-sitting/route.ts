import { NextRequest, NextResponse } from "next/server"

import { isAlocCatalogScenario } from "@/lib/aloc-catalog-adapter"
import {
  getPreviewMockSittingEngine,
  type SittingMode,
} from "@/lib/mock-sitting-engine"
import {
  isMockExamBoard,
  isMockPickerPreviewEnabled,
  type SavedLearnerProfile,
} from "@/lib/mock-subject-matcher"

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow",
}

const DEFAULT_PREVIEW_PROFILES: Readonly<Record<"JAMB" | "WAEC", SavedLearnerProfile>> = {
  JAMB: {
    learningMode: "exam",
    classLevel: null,
    examType: "JAMB",
    examBoards: ["JAMB", "WAEC"],
    hasExplicitExamBoards: true,
    subjects: ["English Language", "Mathematics", "Physics", "Chemistry"],
  },
  WAEC: {
    learningMode: "exam",
    classLevel: null,
    examType: "WAEC",
    examBoards: ["JAMB", "WAEC"],
    hasExplicitExamBoards: true,
    subjects: ["English Language", "Physics", "Chemistry", "Biology"],
  },
}

function sanitizeLearnerId(raw: unknown): string {
  if (typeof raw !== "string") return "preview-learner"
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64)
  return cleaned || "preview-learner"
}

function sanitizeStringArray(raw: unknown, max: number): string[] | null {
  if (!Array.isArray(raw)) return null
  const out: string[] = []
  for (const item of raw) {
    if (typeof item === "string" && item.trim()) {
      out.push(item.trim().slice(0, 80))
    }
    if (out.length >= max) break
  }
  return out
}

function isSittingMode(raw: unknown): raw is SittingMode {
  return raw === "quick_demo" || raw === "full"
}

/**
 * Isolated synthetic preview API for the timed mock sitting engine.
 * - Returns 404 on production deployments (`VERCEL_ENV === "production"`).
 * - Zero database imports and zero live question-bank calls.
 * - Never returns answer keys or explanations while a sitting is active.
 */
export async function GET(request: NextRequest) {
  if (!isMockPickerPreviewEnabled()) {
    return NextResponse.json({ error: "Not found" }, { status: 404, headers: NO_STORE_HEADERS })
  }

  const params = request.nextUrl.searchParams
  const learnerId = sanitizeLearnerId(params.get("learnerId"))
  const attemptId = params.get("attemptId")?.trim() || null
  const isPro = params.get("isPro") === "true"

  const engine = getPreviewMockSittingEngine()
  const overview = engine.getLearnerOverview({ learnerId, isPro })

  if (!attemptId) {
    return NextResponse.json(
      { ok: true, learnerId, overview },
      { headers: NO_STORE_HEADERS },
    )
  }

  const stateResult = engine.getAttemptState({ learnerId, attemptId, isPro })
  if (!stateResult.ok) {
    return NextResponse.json(
      { ok: false, error: stateResult.message, code: stateResult.code, overview },
      { status: stateResult.status, headers: NO_STORE_HEADERS },
    )
  }

  return NextResponse.json(
    { ...stateResult, learnerId, overview },
    { headers: NO_STORE_HEADERS },
  )
}

export async function POST(request: NextRequest) {
  if (!isMockPickerPreviewEnabled()) {
    return NextResponse.json({ error: "Not found" }, { status: 404, headers: NO_STORE_HEADERS })
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { ok: false, error: "Request body must be a JSON object." },
      { status: 400, headers: NO_STORE_HEADERS },
    )
  }

  const action = body.action
  const learnerId = sanitizeLearnerId(body.learnerId)
  const isPro = body.isPro === true
  const engine = getPreviewMockSittingEngine()

  if (action === "reset_quota") {
    engine.resetLearnerPreview(learnerId)
    return NextResponse.json(
      { ok: true, overview: engine.getLearnerOverview({ learnerId, isPro }) },
      { headers: NO_STORE_HEADERS },
    )
  }

  if (action === "start") {
    const board = isMockExamBoard(body.board) ? body.board : "JAMB"
    const mode = isSittingMode(body.mode) ? body.mode : "quick_demo"
    const scenario =
      body.scenario === undefined
        ? "default"
        : isAlocCatalogScenario(body.scenario)
          ? body.scenario
          : null

    if (!scenario) {
      return NextResponse.json(
        { ok: false, error: "Unknown availability scenario." },
        { status: 400, headers: NO_STORE_HEADERS },
      )
    }

    const idempotencyKey =
      typeof body.idempotencyKey === "string" && body.idempotencyKey.trim().length > 0
        ? body.idempotencyKey.trim().slice(0, 100)
        : `start-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

    const profile =
      board === "WAEC" ? DEFAULT_PREVIEW_PROFILES.WAEC : DEFAULT_PREVIEW_PROFILES.JAMB
    const providedSubjects = sanitizeStringArray(body.selectedSavedNames, 6)
    const selectedSavedNames =
      providedSubjects && providedSubjects.length > 0
        ? providedSubjects
        : board === "WAEC"
          ? ["Physics"]
          : ["English Language", "Mathematics", "Physics", "Chemistry"]

    const started = engine.startSitting({
      learnerId,
      profile,
      board,
      selectedSavedNames,
      mode,
      idempotencyKey,
      isPro,
      scenario,
    })

    const overview = engine.getLearnerOverview({ learnerId, isPro })
    if (!started.ok) {
      return NextResponse.json(
        {
          ok: false,
          code: started.code,
          error: started.message,
          quotaCharged: false,
          quota: started.quota,
          overview,
        },
        { status: started.status, headers: NO_STORE_HEADERS },
      )
    }

    return NextResponse.json(
      { ...started, overview },
      { headers: NO_STORE_HEADERS },
    )
  }

  const attemptId = typeof body.attemptId === "string" ? body.attemptId.trim() : ""
  if (!attemptId) {
    return NextResponse.json(
      { ok: false, error: "Missing mock sitting ID." },
      { status: 400, headers: NO_STORE_HEADERS },
    )
  }

  if (action === "save") {
    const answers =
      body.answers && typeof body.answers === "object" && !Array.isArray(body.answers)
        ? (body.answers as Record<string, unknown>)
        : null
    if (!answers) {
      return NextResponse.json(
        { ok: false, error: "Answers must be an object." },
        { status: 400, headers: NO_STORE_HEADERS },
      )
    }
    const saved = engine.saveAnswers({ learnerId, attemptId, answers })
    if (!saved.ok) {
      return NextResponse.json(
        { ok: false, code: saved.code, error: saved.message },
        { status: saved.status, headers: NO_STORE_HEADERS },
      )
    }
    return NextResponse.json(
      { ...saved, overview: engine.getLearnerOverview({ learnerId, isPro }) },
      { headers: NO_STORE_HEADERS },
    )
  }

  if (action === "submit") {
    const finalAnswers =
      body.finalAnswers && typeof body.finalAnswers === "object" && !Array.isArray(body.finalAnswers)
        ? (body.finalAnswers as Record<string, unknown>)
        : undefined
    const submitted = engine.submitSitting({ learnerId, attemptId, finalAnswers })
    if (!submitted.ok) {
      return NextResponse.json(
        { ok: false, code: submitted.code, error: submitted.message },
        { status: submitted.status, headers: NO_STORE_HEADERS },
      )
    }
    return NextResponse.json(
      { ok: true, review: submitted.review, overview: engine.getLearnerOverview({ learnerId, isPro }) },
      { headers: NO_STORE_HEADERS },
    )
  }

  if (action === "force_expire") {
    const expired = engine.forceExpireAttempt({ learnerId, attemptId })
    if (!expired.ok) {
      return NextResponse.json(
        { ok: false, code: expired.code, error: expired.message },
        { status: expired.status, headers: NO_STORE_HEADERS },
      )
    }
    return NextResponse.json(
      { ok: true, review: expired.review, overview: engine.getLearnerOverview({ learnerId, isPro }) },
      { headers: NO_STORE_HEADERS },
    )
  }

  return NextResponse.json(
    { ok: false, error: "Unsupported preview action." },
    { status: 400, headers: NO_STORE_HEADERS },
  )
}
