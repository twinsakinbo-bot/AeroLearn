import "server-only"

import { getAdminDb } from "@/lib/db-admin"
import type {
  DurableMockRepository,
  StoredDurableSitting,
} from "@/lib/durable-mock-sittings"
import {
  buildLiveBankCatalogResult,
  normalizeBankRowToMockQuestion,
  type RawBankQuestionRow,
} from "@/lib/live-question-bank"
import type { AdmittedSection } from "@/lib/mock-sitting-admission"
import type { SittingMode, SittingReviewResult } from "@/lib/mock-sitting-engine"
import type { FixtureMockQuestion, OptionKey } from "@/lib/mock-sitting-fixtures"
import type { MockExamBoard } from "@/lib/mock-subject-catalog"
import { getSupabaseAdmin } from "@/lib/supabase/admin"

interface DbMockSittingRow {
  id: string
  user_id: string
  idempotency_key: string
  board: "JAMB" | "WAEC"
  mode: SittingMode
  status: "active" | "submitted"
  content_identity: string
  week_key: string
  quota_charged: boolean
  started_at: string
  expires_at: string
  submitted_at: string | null
  expired_auto_submit: boolean
  sections: AdmittedSection[]
  questions: FixtureMockQuestion[]
  answers: Record<string, OptionKey>
  review: SittingReviewResult | null
}

function mapRow(row: DbMockSittingRow): StoredDurableSitting {
  return {
    id: row.id,
    userId: row.user_id,
    idempotencyKey: row.idempotency_key,
    board: row.board,
    mode: row.mode,
    status: row.status,
    contentIdentity: row.content_identity,
    weekKey: row.week_key,
    quotaCharged: Boolean(row.quota_charged),
    startedAtIso: new Date(row.started_at).toISOString(),
    expiresAtIso: new Date(row.expires_at).toISOString(),
    submittedAtIso: row.submitted_at ? new Date(row.submitted_at).toISOString() : null,
    expiredAutoSubmit: Boolean(row.expired_auto_submit),
    sections: Array.isArray(row.sections) ? row.sections : [],
    questions: Array.isArray(row.questions) ? row.questions : [],
    answers:
      row.answers && typeof row.answers === "object" && !Array.isArray(row.answers)
        ? row.answers
        : {},
    review: row.review ?? null,
  }
}

export async function fetchPracticeQuestionRowsForBoard(
  board: MockExamBoard,
  maxRows = 2_500,
): Promise<RawBankQuestionRow[]> {
  const { data, error } = await getSupabaseAdmin()
    .from("practice_questions")
    .select("id, data")
    .filter("data->>exam", "eq", board)
    .limit(maxRows)

  if (error) {
    console.warn(`Could not read live practice_questions for ${board}:`, error.message)
    return []
  }

  return ((data ?? []) as Array<{ id?: unknown; data?: unknown }>)
    .filter(
      (row): row is { id: string; data: Record<string, unknown> } =>
        typeof row.id === "string" &&
        Boolean(row.data) &&
        typeof row.data === "object" &&
        !Array.isArray(row.data),
    )
    .map((row) => ({ id: row.id, data: row.data }))
}

export function createSupabaseDurableMockRepository(): DurableMockRepository {
  return {
    async getUserProfile(uid: string) {
      const snap = await getAdminDb().collection("users").doc(uid).get()
      return snap.exists ? ((snap.data() as Record<string, unknown> | undefined) ?? null) : null
    },

    async getLiveCatalog({ board, nowMs }) {
      const rows = await fetchPracticeQuestionRowsForBoard(board)
      if (rows.length === 0) return null
      const live = buildLiveBankCatalogResult({ rows, board, nowMs })
      return live.entries.length > 0 ? live : null
    },

    async listBankQuestions({ board, subjects, nowMs }) {
      const rows = await fetchPracticeQuestionRowsForBoard(board)
      if (rows.length === 0) return []
      const wanted = new Set(subjects)
      const expectedExamType: "jamb" | "waec" = board === "JAMB" ? "jamb" : "waec"
      const maxYear = new Date(nowMs).getUTCFullYear()
      const out: FixtureMockQuestion[] = []
      for (const row of rows) {
        const normalized = normalizeBankRowToMockQuestion({ row, expectedExamType, maxYear })
        if (normalized && wanted.has(normalized.subject)) {
          out.push(normalized)
        }
      }
      return out
    },

    async listUserSittings(uid: string, limit: number) {
      const { data, error } = await getSupabaseAdmin()
        .from("mock_sittings")
        .select("*")
        .eq("user_id", uid)
        .order("started_at", { ascending: false })
        .limit(limit)

      if (error) throw new Error(`Could not list mock sittings: ${error.message}`)
      return ((data ?? []) as DbMockSittingRow[]).map(mapRow)
    },

    async getSittingById(attemptId: string) {
      const { data, error } = await getSupabaseAdmin()
        .from("mock_sittings")
        .select("*")
        .eq("id", attemptId)
        .maybeSingle()

      if (error) throw new Error(`Could not read mock sitting: ${error.message}`)
      return data ? mapRow(data as DbMockSittingRow) : null
    },

    async countChargedInWeek(uid: string, weekKey: string) {
      const { count, error } = await getSupabaseAdmin()
        .from("mock_sittings")
        .select("id", { count: "exact", head: true })
        .eq("user_id", uid)
        .eq("week_key", weekKey)
        .eq("quota_charged", true)

      if (error) throw new Error(`Could not read weekly mock allowance: ${error.message}`)
      return count ?? 0
    },

    async startSittingAtomic(input) {
      const { data, error } = await getSupabaseAdmin().rpc("start_mock_sitting_atomic", {
        p_id: input.id,
        p_user_id: input.userId,
        p_idempotency_key: input.idempotencyKey,
        p_board: input.board,
        p_mode: input.mode,
        p_content_identity: input.contentIdentity,
        p_week_key: input.weekKey,
        p_is_pro: input.isPro,
        p_weekly_limit: input.weeklyLimit,
        p_started_at: input.startedAtIso,
        p_expires_at: input.expiresAtIso,
        p_sections: input.sections,
        p_questions: input.questions,
      })

      if (error) throw new Error(`Could not start mock sitting: ${error.message}`)
      const row = (Array.isArray(data) ? data[0] : data) as
        | { outcome: "created" | "reused" | "active_exists" | "weekly_limit_reached"; attempt_id: string | null; used_count: number }
        | undefined
      if (!row) throw new Error("Mock sitting start returned no outcome.")
      return {
        outcome: row.outcome,
        attemptId: row.attempt_id,
        usedCount: Number(row.used_count ?? 0),
      }
    },

    async saveAnswersAtomic(input) {
      const { data, error } = await getSupabaseAdmin().rpc("save_mock_sitting_answers_atomic", {
        p_attempt_id: input.attemptId,
        p_user_id: input.userId,
        p_answers: input.answers,
        p_now: input.nowIso,
      })

      if (error) throw new Error(`Could not save mock answers: ${error.message}`)
      const row = (Array.isArray(data) ? data[0] : data) as
        | {
            outcome: "saved" | "not_found" | "forbidden" | "already_submitted" | "expired"
            answers: Record<string, OptionKey>
            expires_at: string | null
          }
        | undefined
      if (!row) throw new Error("Answer save returned no outcome.")
      return {
        outcome: row.outcome,
        answers: row.answers ?? {},
        expiresAtIso: row.expires_at ? new Date(row.expires_at).toISOString() : null,
      }
    },

    async finalizeSittingAtomic(input) {
      const { data, error } = await getSupabaseAdmin().rpc("finalize_mock_sitting_atomic", {
        p_attempt_id: input.attemptId,
        p_user_id: input.userId,
        p_review: input.review,
        p_correct: input.correctCount,
        p_total: input.totalQuestions,
        p_xp_gain: input.xpGain,
        p_coins_gain: input.coinsGain,
        p_subjects: input.subjects,
        p_board: input.board,
        p_expired: input.expiredAutoSubmit,
        p_now: input.nowIso,
      })

      if (error) throw new Error(`Could not finalize mock sitting: ${error.message}`)
      const row = (Array.isArray(data) ? data[0] : data) as
        | { outcome: "ok" | "not_found" | "forbidden"; already_submitted: boolean; review: SittingReviewResult | null }
        | undefined
      if (!row) throw new Error("Finalize mock sitting returned no outcome.")
      return {
        outcome: row.outcome,
        alreadySubmitted: Boolean(row.already_submitted),
        review: row.review ?? null,
      }
    },
  }
}
