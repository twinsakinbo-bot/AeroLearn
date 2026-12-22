import { NextRequest, NextResponse } from "next/server"

import { requireUser } from "@/lib/api-auth"
import {
  getDurableMockOverview,
  isStagedMockSittingEnabled,
  saveDurableMockAnswers,
  startDurableMockSitting,
  submitDurableMockSitting,
} from "@/lib/durable-mock-sittings"
import type { SittingMode } from "@/lib/mock-sitting-engine"
import { isMockExamBoard } from "@/lib/mock-subject-matcher"
import { isSupabaseAdminConfigured } from "@/lib/supabase/admin"
import { createSupabaseDurableMockRepository } from "@/lib/supabase/mock-sitting-repo"

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
}

function isSittingMode(raw: unknown): raw is SittingMode {
  return raw === "quick_demo" || raw === "full"
}

function sanitizeStringArray(raw: unknown, max: number): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  for (const item of raw) {
    if (typeof item === "string" && item.trim()) {
      out.push(item.trim().slice(0, 80))
    }
    if (out.length >= max) break
  }
  return out
}

function sanitizeSubjectYears(raw: unknown): Record<string, number | "mixed"> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined
  const out: Record<string, number | "mixed"> = {}
  let count = 0
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const slug = key.trim().toLowerCase().slice(0, 50)
    if (!slug) continue
    if (value === "mixed") {
      out[slug] = "mixed"
      count += 1
    } else {
      const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN
      if (Number.isInteger(parsed) && parsed >= 1978 && parsed <= 2030) {
        out[slug] = parsed
        count += 1
      }
    }
    if (count >= 12) break
  }
  return count > 0 ? out : undefined
}

function unavailableMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : ""
  if (message.includes("mock_sittings") || message.includes("start_mock_sitting_atomic")) {
    return "Durable mock storage migration (0004_mock_sittings.sql) has not been applied to this database yet."
  }
  return "Could not reach mock sitting storage right now. Please try again shortly."
}

/**
 * Authenticated durable timed mock sittings endpoint for staging/preview.
 *
 * - Always runs `requireUser(request)` first (missing/invalid bearer -> 401).
 * - Returns 404 in production unless `AEROLEARN_STAGED_MOCK_SITTING=1`.
 * - Persists active attempts, saved answers, worked reviews, weekly WAT quota,
 *   `quiz_results`, and `users` progress counters in Supabase/Postgres so
 *   reloads and sign-out/sign-in retain everything.
 */
export async function GET(request: NextRequest) {
  const gate = await requireUser(request)
  if (!gate.ok) return gate.response

  if (!isStagedMockSittingEnabled()) {
    return NextResponse.json({ error: "Not found" }, { status: 404, headers: NO_STORE_HEADERS })
  }

  if (!isSupabaseAdminConfigured()) {
    return NextResponse.json(
      { error: "Staged mock storage is not configured on this server." },
      { status: 503, headers: NO_STORE_HEADERS },
    )
  }

  const attemptId = request.nextUrl.searchParams.get("attemptId")?.trim() || null
  try {
    const repo = createSupabaseDurableMockRepository()
    const result = await getDurableMockOverview({
      repo,
      uid: gate.uid,
      attemptId,
    })
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, code: result.code, error: result.error },
        { status: result.status, headers: NO_STORE_HEADERS },
      )
    }
    return NextResponse.json(result, { status: 200, headers: NO_STORE_HEADERS })
  } catch (error) {
    console.error("Failed to load durable mock overview:", error)
    return NextResponse.json(
      { ok: false, error: unavailableMessage(error) },
      { status: 503, headers: NO_STORE_HEADERS },
    )
  }
}

export async function POST(request: NextRequest) {
  const gate = await requireUser(request)
  if (!gate.ok) return gate.response

  if (!isStagedMockSittingEnabled()) {
    return NextResponse.json({ error: "Not found" }, { status: 404, headers: NO_STORE_HEADERS })
  }

  if (!isSupabaseAdminConfigured()) {
    return NextResponse.json(
      { error: "Staged mock storage is not configured on this server." },
      { status: 503, headers: NO_STORE_HEADERS },
    )
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { ok: false, error: "Request body must be a JSON object." },
      { status: 400, headers: NO_STORE_HEADERS },
    )
  }

  const action = body.action
  const repo = createSupabaseDurableMockRepository()

  try {
    if (action === "start") {
      if (!isMockExamBoard(body.board)) {
        return NextResponse.json(
          { ok: false, error: "Choose a supported exam board." },
          { status: 400, headers: NO_STORE_HEADERS },
        )
      }
      const mode: SittingMode = isSittingMode(body.mode) ? body.mode : "full"
      const selectedSavedNames = sanitizeStringArray(body.selectedSavedNames, 8)
      const subjectYears = sanitizeSubjectYears(body.subjectYears)
      const idempotencyKey =
        typeof body.idempotencyKey === "string" && body.idempotencyKey.trim().length > 0
          ? body.idempotencyKey.trim().slice(0, 100)
          : `start-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

      const started = await startDurableMockSitting({
        repo,
        uid: gate.uid,
        board: body.board,
        selectedSavedNames,
        subjectYears,
        mode,
        idempotencyKey,
      })

      if (!started.ok) {
        return NextResponse.json(
          {
            ok: false,
            code: started.code,
            error: started.error,
            quotaCharged: false,
            quota: started.quota,
          },
          { status: started.status, headers: NO_STORE_HEADERS },
        )
      }
      return NextResponse.json(started, { status: 200, headers: NO_STORE_HEADERS })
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
      const saved = await saveDurableMockAnswers({
        repo,
        uid: gate.uid,
        attemptId,
        answers,
      })
      if (!saved.ok) {
        return NextResponse.json(
          { ok: false, code: saved.code, error: saved.error },
          { status: saved.status, headers: NO_STORE_HEADERS },
        )
      }
      return NextResponse.json(saved, { status: 200, headers: NO_STORE_HEADERS })
    }

    if (action === "submit") {
      const finalAnswers =
        body.finalAnswers &&
        typeof body.finalAnswers === "object" &&
        !Array.isArray(body.finalAnswers)
          ? (body.finalAnswers as Record<string, unknown>)
          : undefined
      const submitted = await submitDurableMockSitting({
        repo,
        uid: gate.uid,
        attemptId,
        finalAnswers,
      })
      if (!submitted.ok) {
        return NextResponse.json(
          { ok: false, code: submitted.code, error: submitted.error },
          { status: submitted.status, headers: NO_STORE_HEADERS },
        )
      }
      const overview = await getDurableMockOverview({ repo, uid: gate.uid })
      return NextResponse.json(
        {
          ...submitted,
          history: overview.ok ? overview.history : [],
        },
        { status: 200, headers: NO_STORE_HEADERS },
      )
    }

    return NextResponse.json(
      { ok: false, error: "Unsupported mock sitting action." },
      { status: 400, headers: NO_STORE_HEADERS },
    )
  } catch (error) {
    console.error("Durable mock sitting request failed:", error)
    return NextResponse.json(
      { ok: false, error: unavailableMessage(error) },
      { status: 503, headers: NO_STORE_HEADERS },
    )
  }
}
