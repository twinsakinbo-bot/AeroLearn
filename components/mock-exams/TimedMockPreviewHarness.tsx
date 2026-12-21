"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FlaskConical,
  Grid,
  Loader2,
  Play,
  RotateCcw,
  ShieldCheck,
  Trophy,
  X,
  XCircle,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Logo } from "@/components/ui/logo"
import { ThemeToggle } from "@/components/ui/theme-toggle"
import type { MockQuotaStatus } from "@/lib/mock-quota"
import type {
  ClientSittingView,
  LearnerAttemptSummary,
  SittingMode,
  SittingReviewResult,
} from "@/lib/mock-sitting-engine"
import type { OptionKey } from "@/lib/mock-sitting-fixtures"
import { cn } from "@/lib/utils"

const STORAGE_KEY = "aerolearn-timed-mock-preview-v1"
const OPTION_LETTERS: readonly OptionKey[] = ["a", "b", "c", "d"]

const JAMB_PREVIEW_SUBJECTS = ["English Language", "Mathematics", "Physics", "Chemistry"]
const WAEC_PREVIEW_SUBJECT_OPTIONS = ["Physics", "Chemistry", "Biology", "English Language"]

interface StoredSession {
  learnerId: string
  activeAttemptId: string | null
  isPro: boolean
}

interface OverviewPayload {
  quota: MockQuotaStatus
  history: readonly LearnerAttemptSummary[]
}

function formatClock(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds))
  const h = Math.floor(clamped / 3600)
  const m = Math.floor((clamped % 3600) / 60)
  const s = clamped % 60
  const mm = String(m).padStart(2, "0")
  const ss = String(s).padStart(2, "0")
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

function makeLearnerId(): string {
  return `preview-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

export function TimedMockPreviewHarness() {
  const [learnerId, setLearnerId] = useState<string>("")
  const [hydrated, setHydrated] = useState(false)

  const [board, setBoard] = useState<"JAMB" | "WAEC">("JAMB")
  const [mode, setMode] = useState<SittingMode>("quick_demo")
  const [waecSubject, setWaecSubject] = useState<string>("Physics")
  const [isPro, setIsPro] = useState(false)

  const [overview, setOverview] = useState<OverviewPayload | null>(null)
  const [activeSitting, setActiveSitting] = useState<ClientSittingView | null>(null)
  const [review, setReview] = useState<SittingReviewResult | null>(null)

  const [answers, setAnswers] = useState<Record<string, OptionKey>>({})
  const [currentIndex, setCurrentIndex] = useState(0)
  const [remainingSeconds, setRemainingSeconds] = useState(0)

  const [busy, setBusy] = useState(false)
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle")
  const [banner, setBanner] = useState<{ tone: "error" | "success" | "info"; text: string } | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  const autoSubmittedAttemptRef = useRef<string | null>(null)

  const persistSession = useCallback((next: StoredSession) => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      // Preview still works without browser storage.
    }
  }, [])

  const loadState = useCallback(
    async (targetLearnerId: string, attemptId: string | null, nextIsPro: boolean) => {
      try {
        const qs = new URLSearchParams({
          learnerId: targetLearnerId,
          isPro: String(nextIsPro),
          ...(attemptId ? { attemptId } : {}),
        })
        const res = await fetch(`/api/preview/mock-sitting?${qs.toString()}`, {
          cache: "no-store",
        })
        const json = await res.json().catch(() => null)
        if (!res.ok || !json?.ok) {
          if (json?.overview) setOverview(json.overview)
          if (attemptId && res.status === 404) {
            persistSession({ learnerId: targetLearnerId, activeAttemptId: null, isPro: nextIsPro })
          }
          return
        }
        setOverview(json.overview)
        if (json.state === "active" && json.attempt) {
          const sitting = json.attempt as ClientSittingView
          setActiveSitting(sitting)
          setReview(null)
          setAnswers({ ...sitting.savedAnswers })
          setRemainingSeconds(sitting.remainingSeconds)
          setCurrentIndex(0)
          autoSubmittedAttemptRef.current = null
        } else if (json.state === "submitted" && json.review) {
          setActiveSitting(null)
          setReview(json.review as SittingReviewResult)
          persistSession({ learnerId: targetLearnerId, activeAttemptId: null, isPro: nextIsPro })
        }
      } catch {
        setBanner({ tone: "error", text: "Could not reach the preview mock service. Please try again." })
      }
    },
    [persistSession],
  )

  // Restore session and resume active sitting on page reload.
  useEffect(() => {
    let initialLearnerId = makeLearnerId()
    let initialAttemptId: string | null = null
    let initialIsPro = false

    try {
      const raw = sessionStorage.getItem(STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StoredSession>
        if (typeof parsed.learnerId === "string" && parsed.learnerId.trim()) {
          initialLearnerId = parsed.learnerId.trim()
        }
        if (typeof parsed.activeAttemptId === "string" && parsed.activeAttemptId.trim()) {
          initialAttemptId = parsed.activeAttemptId.trim()
        }
        if (typeof parsed.isPro === "boolean") {
          initialIsPro = parsed.isPro
        }
      } else {
        sessionStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ learnerId: initialLearnerId, activeAttemptId: null, isPro: false }),
        )
      }
    } catch {
      // Ignore blocked storage.
    }

    setLearnerId(initialLearnerId)
    setIsPro(initialIsPro)
    setHydrated(true)
    void loadState(initialLearnerId, initialAttemptId, initialIsPro)
  }, [loadState])

  const submitAttempt = useCallback(
    async (attemptId: string) => {
      if (!learnerId) return
      setBusy(true)
      setConfirmOpen(false)
      setBanner(null)
      try {
        const res = await fetch("/api/preview/mock-sitting", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({
            action: "submit",
            learnerId,
            attemptId,
            isPro,
            finalAnswers: answers,
          }),
        })
        const json = await res.json().catch(() => null)
        if (!res.ok || !json?.ok) {
          setBanner({ tone: "error", text: json?.error || "Could not submit your mock. Try again." })
          return
        }
        setActiveSitting(null)
        setReview(json.review as SittingReviewResult)
        if (json.overview) setOverview(json.overview)
        persistSession({ learnerId, activeAttemptId: null, isPro })
      } catch {
        setBanner({ tone: "error", text: "Network error while submitting. Your saved answers are safe." })
      } finally {
        setBusy(false)
      }
    },
    [learnerId, isPro, answers, persistSession],
  )

  // Countdown synced against authoritative server expiresAtIso.
  useEffect(() => {
    if (!activeSitting) return
    const expiresMs = Date.parse(activeSitting.expiresAtIso)
    const tick = () => {
      const next = Math.max(0, Math.ceil((expiresMs - Date.now()) / 1_000))
      setRemainingSeconds(next)
      if (next === 0 && autoSubmittedAttemptRef.current !== activeSitting.attemptId) {
        autoSubmittedAttemptRef.current = activeSitting.attemptId
        void submitAttempt(activeSitting.attemptId)
      }
    }
    tick()
    const timer = window.setInterval(tick, 1_000)
    return () => window.clearInterval(timer)
  }, [activeSitting, submitAttempt])

  const handleStart = async () => {
    if (!learnerId) return
    setBusy(true)
    setBanner(null)
    try {
      const idempotencyKey = `ui-${board}-${mode}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      const res = await fetch("/api/preview/mock-sitting", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          action: "start",
          learnerId,
          board,
          mode,
          isPro,
          selectedSavedNames: board === "JAMB" ? JAMB_PREVIEW_SUBJECTS : [waecSubject],
          idempotencyKey,
        }),
      })
      const json = await res.json().catch(() => null)
      if (json?.overview) setOverview(json.overview)
      if (!res.ok || !json?.ok) {
        setBanner({ tone: "error", text: json?.error || "Could not start the mock right now." })
        return
      }
      const sitting = json.attempt as ClientSittingView
      setActiveSitting(sitting)
      setReview(null)
      setAnswers({ ...sitting.savedAnswers })
      setRemainingSeconds(sitting.remainingSeconds)
      setCurrentIndex(0)
      setSaveState("idle")
      autoSubmittedAttemptRef.current = null
      persistSession({ learnerId, activeAttemptId: sitting.attemptId, isPro })
    } catch {
      setBanner({ tone: "error", text: "Network error starting the sample mock. No attempt was used." })
    } finally {
      setBusy(false)
    }
  }

  const handlePickOption = async (questionId: string, option: OptionKey) => {
    if (!activeSitting || !learnerId) return
    setAnswers((prev) => ({ ...prev, [questionId]: option }))
    setSaveState("saving")
    try {
      const res = await fetch("/api/preview/mock-sitting", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          action: "save",
          learnerId,
          attemptId: activeSitting.attemptId,
          isPro,
          answers: { [questionId]: option },
        }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok || !json?.ok) {
        setSaveState("error")
        return
      }
      if (json.expired && json.review) {
        setActiveSitting(null)
        setReview(json.review as SittingReviewResult)
        if (json.overview) setOverview(json.overview)
        persistSession({ learnerId, activeAttemptId: null, isPro })
        return
      }
      if (typeof json.remainingSeconds === "number") {
        setRemainingSeconds(json.remainingSeconds)
      }
      setSaveState("saved")
    } catch {
      setSaveState("error")
    }
  }

  const handleResetQuota = async () => {
    if (!learnerId) return
    setBusy(true)
    setBanner(null)
    try {
      const res = await fetch("/api/preview/mock-sitting", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ action: "reset_quota", learnerId, isPro }),
      })
      const json = await res.json().catch(() => null)
      if (res.ok && json?.ok) {
        setOverview(json.overview)
        setActiveSitting(null)
        setReview(null)
        persistSession({ learnerId, activeAttemptId: null, isPro })
        setBanner({ tone: "success", text: "Preview quota reset to 2 of 2 mocks for this week." })
      }
    } finally {
      setBusy(false)
    }
  }

  const handleTogglePlan = (nextIsPro: boolean) => {
    setIsPro(nextIsPro)
    if (learnerId) {
      persistSession({
        learnerId,
        activeAttemptId: activeSitting?.attemptId ?? null,
        isPro: nextIsPro,
      })
      void loadState(learnerId, activeSitting?.attemptId ?? null, nextIsPro)
    }
  }

  const currentQuestion = activeSitting?.questions[currentIndex] ?? null
  const answeredCount = useMemo(() => {
    if (!activeSitting) return 0
    return activeSitting.questions.filter((q) => Boolean(answers[q.id])).length
  }, [activeSitting, answers])

  const quota = overview?.quota ?? null
  const quotaLabel = quota
    ? quota.isPro
      ? "Unlimited mocks (Pro preview)"
      : `${quota.remaining} of ${quota.limit} mocks left this week`
    : "Checking preview quota…"

  const unansweredOnSubmit = activeSitting ? activeSitting.questions.length - answeredCount : 0

  return (
    <div className="min-h-screen bg-background">
      {/* Compact mobile-safe top header */}
      <header className="sticky top-0 z-30 border-b border-hairline bg-surface/90 backdrop-blur-md">
        <div className="container-page flex h-16 items-center justify-between gap-2 px-4 sm:gap-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Link href="/" aria-label="AeroLearn home" className="shrink-0">
              <Logo showText size="sm" />
            </Link>
            <Badge tone="accent" className="shrink-0 whitespace-nowrap">
              <FlaskConical size={12} aria-hidden="true" />
              Preview
            </Badge>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <ThemeToggle className="h-11 w-11 shrink-0" />
          </div>
        </div>
      </header>

      <main id="main" className="container-page space-y-6 py-6 sm:py-8">
        {/* Clean wrapping preview switcher links (zero header crowding at 360px) */}
        <nav
          aria-label="Preview screens"
          className="flex flex-wrap items-center gap-2 border-b border-hairline pb-4"
        >
          <Link href="/preview/mock-subject-picker" className="btn-secondary min-h-[44px] text-caption">
            Subject picker
          </Link>
          <Link href="/preview/onboarding-and-mocks" className="btn-secondary min-h-[44px] text-caption">
            Setup &amp; rules
          </Link>
          <Link
            href="/preview/timed-mock"
            aria-current="page"
            className="btn-primary min-h-[44px] text-caption"
          >
            Timed mock
          </Link>
        </nav>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="eyebrow mb-2">Sample timed mock · Live site unchanged</p>
            <h1 className="text-h1 text-foreground">Timed mock sitting preview</h1>
            <p className="mt-2 max-w-prose text-body text-muted">
              Try a sample timed exam with server-side answer hiding, auto-save on reload,
              worked results, and a free limit of 2 mocks per week (resets Monday 00:00 WAT).
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <span className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-hairline bg-surface px-3 text-caption font-bold text-foreground nums-tabular">
              <Clock size={14} className="shrink-0 text-brand" aria-hidden="true" />
              <span>{quotaLabel}</span>
            </span>
          </div>
        </div>

        {banner && (
          <div
            role={banner.tone === "error" ? "alert" : "status"}
            className={cn(
              "flex items-start gap-2.5 rounded-lg border-2 p-4 text-body-sm",
              banner.tone === "error"
                ? "border-danger/35 bg-danger/[0.06] text-danger"
                : banner.tone === "success"
                  ? "border-success/35 bg-success/[0.06] text-foreground"
                  : "border-brand/25 bg-brand/[0.06] text-foreground",
            )}
          >
            {banner.tone === "error" ? (
              <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
            )}
            <span>{banner.text}</span>
          </div>
        )}

        {/* SETUP VIEW */}
        {!activeSitting && !review && (
          <section className="card space-y-6 p-4 sm:p-6" aria-labelledby="setup-heading">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-4">
              <div>
                <h2 id="setup-heading" className="text-h3 font-extrabold text-foreground">
                  Set up a sample timed mock
                </h2>
                <p className="mt-1 text-caption text-muted">
                  <ShieldCheck size={14} className="mr-1 inline text-success" aria-hidden="true" />
                  These are original sample practice questions for testing only, not official past papers.
                </p>
              </div>
              <Badge tone="neutral">Resets Monday 00:00 WAT</Badge>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div className="space-y-2">
                <span className="field-label block">Exam</span>
                <div className="flex flex-wrap gap-2">
                  {(["JAMB", "WAEC"] as const).map((item) => (
                    <button
                      key={item}
                      type="button"
                      aria-pressed={board === item}
                      onClick={() => setBoard(item)}
                      className={cn(
                        "min-h-[44px] rounded-lg border-2 px-4 text-body-sm font-bold transition-colors",
                        board === item
                          ? "border-brand bg-brand/[0.08] text-brand"
                          : "border-hairline bg-surface text-foreground hover:bg-surface-hover",
                      )}
                    >
                      {item === "JAMB" ? "JAMB" : "WAEC Objective"}
                    </button>
                  ))}
                </div>
                <p className="text-caption text-muted">
                  {board === "JAMB"
                    ? "Includes English Language, Mathematics, Physics, and Chemistry."
                    : "Single-subject objective paper."}
                </p>
              </div>

              <div className="space-y-2">
                <span className="field-label block">Paper length</span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    aria-pressed={mode === "quick_demo"}
                    onClick={() => setMode("quick_demo")}
                    className={cn(
                      "min-h-[44px] rounded-lg border-2 px-4 text-body-sm font-bold transition-colors",
                      mode === "quick_demo"
                        ? "border-brand bg-brand/[0.08] text-brand"
                        : "border-hairline bg-surface text-foreground hover:bg-surface-hover",
                    )}
                  >
                    Quick demo (8 Q · 5 mins)
                  </button>
                  <button
                    type="button"
                    aria-pressed={mode === "full"}
                    onClick={() => setMode("full")}
                    className={cn(
                      "min-h-[44px] rounded-lg border-2 px-4 text-body-sm font-bold transition-colors",
                      mode === "full"
                        ? "border-brand bg-brand/[0.08] text-brand"
                        : "border-hairline bg-surface text-foreground hover:bg-surface-hover",
                    )}
                  >
                    {board === "JAMB" ? "Full length (180 Q · 120 mins)" : "Full length (50 Q · 60 mins)"}
                  </button>
                </div>
              </div>

              {board === "WAEC" && (
                <div className="space-y-2">
                  <label htmlFor="waec-subject" className="field-label block">
                    WAEC subject
                  </label>
                  <select
                    id="waec-subject"
                    value={waecSubject}
                    onChange={(event) => setWaecSubject(event.target.value)}
                    className="select-premium min-h-[44px]"
                  >
                    {WAEC_PREVIEW_SUBJECT_OPTIONS.map((subj) => (
                      <option key={subj} value={subj}>
                        {subj}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-2">
                <span className="field-label block">Preview plan</span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    aria-pressed={!isPro}
                    onClick={() => handleTogglePlan(false)}
                    className={cn(
                      "min-h-[44px] rounded-lg border-2 px-4 text-body-sm font-bold transition-colors",
                      !isPro
                        ? "border-brand bg-brand/[0.08] text-brand"
                        : "border-hairline bg-surface text-foreground hover:bg-surface-hover",
                    )}
                  >
                    Free (2/week)
                  </button>
                  <button
                    type="button"
                    aria-pressed={isPro}
                    onClick={() => handleTogglePlan(true)}
                    className={cn(
                      "min-h-[44px] rounded-lg border-2 px-4 text-body-sm font-bold transition-colors",
                      isPro
                        ? "border-brand bg-brand/[0.08] text-brand"
                        : "border-hairline bg-surface text-foreground hover:bg-surface-hover",
                    )}
                  >
                    Pro (Unlimited)
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-3 border-t border-hairline pt-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleStart}
                  disabled={!hydrated || busy}
                  className="btn-primary min-h-[44px]"
                >
                  {busy ? (
                    <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Play size={16} aria-hidden="true" />
                  )}
                  Start sample timed mock
                </button>
                <button
                  type="button"
                  onClick={handleResetQuota}
                  disabled={!hydrated || busy}
                  className="btn-secondary min-h-[44px]"
                >
                  <RotateCcw size={15} aria-hidden="true" />
                  Reset preview quota
                </button>
              </div>
              {quota && (
                <p className="text-caption text-muted nums-tabular">
                  {quota.isPro
                    ? "Pro preview has unlimited sample mocks."
                    : `${quota.used} of ${quota.limit} used this week · ${quota.resetsLabel}`}
                </p>
              )}
            </div>

            {overview && overview.history.length > 0 && (
              <div className="border-t border-hairline pt-5">
                <h3 className="mb-3 text-overline uppercase text-subtle">Recent preview sittings</h3>
                <ul className="space-y-2">
                  {overview.history.map((entry) => (
                    <li
                      key={entry.attemptId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-surface-sunken px-4 py-3 text-body-sm"
                    >
                      <span className="font-semibold text-foreground">
                        {entry.board} ({entry.mode === "quick_demo" ? "Quick demo" : "Full length"})
                      </span>
                      <span className="text-caption font-semibold text-muted nums-tabular">
                        {entry.status === "submitted"
                          ? `${entry.correctCount}/${entry.totalQuestions} (${entry.percentage}%)`
                          : "In progress"}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {/* ACTIVE CBT VIEW */}
        {activeSitting && currentQuestion && (
          <section className="space-y-4" aria-label="Active sample timed mock">
            {/* Sticky timer + progress bar */}
            <div className="card sticky top-[4.5rem] z-20 flex flex-wrap items-center justify-between gap-2.5 p-3 sm:p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  role="timer"
                  aria-live="off"
                  className={cn(
                    "inline-flex min-h-[44px] items-center gap-2 rounded-lg border-2 px-3 text-body-sm font-extrabold nums-tabular",
                    remainingSeconds < 60
                      ? "border-danger/40 bg-danger/[0.08] text-danger"
                      : "border-brand/30 bg-brand/[0.06] text-foreground",
                  )}
                >
                  <Clock size={16} aria-hidden="true" />
                  {formatClock(remainingSeconds)}
                </span>
                <span className="text-caption font-semibold text-muted nums-tabular">
                  {answeredCount} of {activeSitting.questions.length} answered
                </span>
                <span className="text-caption font-semibold text-subtle" role="status">
                  {saveState === "saving"
                    ? "Saving…"
                    : saveState === "saved"
                      ? "Saved"
                      : saveState === "error"
                        ? "Retry save"
                        : ""}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDrawerOpen((open) => !open)}
                  className="btn-secondary min-h-[44px] px-3"
                >
                  <Grid size={16} aria-hidden="true" />
                  <span>Questions</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmOpen(true)}
                  disabled={busy}
                  className="btn-primary min-h-[44px] px-4"
                >
                  Submit
                </button>
              </div>
            </div>

            {/* Subject section tabs (JAMB has multiple sections) */}
            {activeSitting.sections.length > 1 && (
              <div
                className="flex flex-wrap gap-2"
                role="tablist"
                aria-label="Exam sections"
              >
                {activeSitting.sections.map((section) => {
                  const isActiveSection =
                    currentIndex >= section.startIndex &&
                    currentIndex < section.endIndexExclusive
                  return (
                    <button
                      key={section.subject}
                      type="button"
                      role="tab"
                      aria-selected={isActiveSection}
                      onClick={() => setCurrentIndex(section.startIndex)}
                      className={cn(
                        "min-h-[44px] rounded-lg border px-3.5 text-caption font-bold transition-colors",
                        isActiveSection
                          ? "border-brand bg-brand/[0.08] text-brand"
                          : "border-hairline bg-surface text-muted hover:text-foreground",
                      )}
                    >
                      {section.label}
                    </button>
                  )
                })}
              </div>
            )}

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_18rem]">
              {/* Question Card */}
              <div className="card space-y-5 p-4 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="brand">
                      <BookOpen size={12} aria-hidden="true" />
                      {currentQuestion.subjectLabel}
                    </Badge>
                    <Badge tone="neutral">Sample timed mock (preview)</Badge>
                  </div>
                  <span className="text-caption font-bold text-muted nums-tabular">
                    Question {currentIndex + 1} of {activeSitting.questions.length}
                  </span>
                </div>

                {currentQuestion.passage && (
                  <aside className="rounded-lg border border-hairline bg-surface-sunken p-4">
                    <p className="mb-1.5 text-overline uppercase text-subtle">
                      Reading passage
                    </p>
                    <p className="text-body-sm leading-relaxed text-foreground">
                      {currentQuestion.passage.text}
                    </p>
                  </aside>
                )}

                <h2 className="text-h4 font-bold leading-snug text-foreground">
                  {currentQuestion.text}
                </h2>

                <ul className="space-y-2.5">
                  {OPTION_LETTERS.map((letter) => {
                    const selected = answers[currentQuestion.id] === letter
                    return (
                      <li key={letter}>
                        <button
                          type="button"
                          aria-pressed={selected}
                          onClick={() => void handlePickOption(currentQuestion.id, letter)}
                          className={cn(
                            "flex min-h-[44px] w-full items-center gap-3 rounded-lg border-2 p-3.5 text-left transition-colors",
                            selected
                              ? "border-brand bg-brand/[0.06]"
                              : "border-hairline bg-surface hover:bg-surface-hover",
                          )}
                        >
                          <span
                            className={cn(
                              "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-caption font-extrabold uppercase",
                              selected
                                ? "bg-brand text-white"
                                : "bg-surface-sunken text-muted",
                            )}
                          >
                            {letter}
                          </span>
                          <span className="min-w-0 flex-1 text-body-sm font-medium text-foreground">
                            {currentQuestion.options[letter]}
                          </span>
                          {selected && (
                            <Check size={16} className="shrink-0 text-brand" aria-hidden="true" />
                          )}
                        </button>
                      </li>
                    )
                  })}
                </ul>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
                  <button
                    type="button"
                    disabled={currentIndex === 0}
                    onClick={() => setCurrentIndex((idx) => Math.max(0, idx - 1))}
                    className="btn-secondary min-h-[44px]"
                  >
                    <ChevronLeft size={16} aria-hidden="true" />
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={currentIndex >= activeSitting.questions.length - 1}
                    onClick={() =>
                      setCurrentIndex((idx) =>
                        Math.min(activeSitting.questions.length - 1, idx + 1),
                      )
                    }
                    className="btn-primary min-h-[44px]"
                  >
                    Next
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Desktop question navigator */}
              <aside className="card hidden p-4 lg:block" aria-label="Question navigator">
                <h3 className="mb-3 text-caption font-bold uppercase tracking-wide text-subtle">
                  Jump to question
                </h3>
                <div className="grid max-h-[26rem] grid-cols-5 gap-2 overflow-y-auto pr-1">
                  {activeSitting.questions.map((q, idx) => {
                    const isAnswered = Boolean(answers[q.id])
                    const isCurrent = idx === currentIndex
                    return (
                      <button
                        key={q.id}
                        type="button"
                        aria-current={isCurrent ? "step" : undefined}
                        onClick={() => setCurrentIndex(idx)}
                        className={cn(
                          "flex min-h-[44px] items-center justify-center rounded-lg border text-caption font-bold nums-tabular transition-colors",
                          isCurrent
                            ? "border-brand bg-brand text-white"
                            : isAnswered
                              ? "border-success/40 bg-success/10 text-success"
                              : "border-hairline bg-surface-sunken text-muted hover:text-foreground",
                        )}
                      >
                        {idx + 1}
                      </button>
                    )
                  })}
                </div>
              </aside>
            </div>

            {/* Mobile question drawer */}
            {drawerOpen && (
              <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Question navigator">
                <button
                  type="button"
                  aria-label="Close navigator"
                  onClick={() => setDrawerOpen(false)}
                  className="absolute inset-0 bg-ink-950/50 backdrop-blur-sm"
                />
                <div className="absolute inset-x-0 bottom-0 max-h-[75vh] overflow-y-auto rounded-t-2xl border-t border-hairline bg-surface p-5 shadow-2xl">
                  <div className="mb-4 flex items-center justify-between">
                    <h3 className="text-h4 font-bold text-foreground">Questions</h3>
                    <button
                      type="button"
                      onClick={() => setDrawerOpen(false)}
                      aria-label="Close navigator"
                      className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-hairline text-muted"
                    >
                      <X size={18} aria-hidden="true" />
                    </button>
                  </div>
                  <div className="grid grid-cols-5 gap-2">
                    {activeSitting.questions.map((q, idx) => {
                      const isAnswered = Boolean(answers[q.id])
                      const isCurrent = idx === currentIndex
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => {
                            setCurrentIndex(idx)
                            setDrawerOpen(false)
                          }}
                          className={cn(
                            "flex min-h-[44px] items-center justify-center rounded-lg border text-caption font-bold nums-tabular",
                            isCurrent
                              ? "border-brand bg-brand text-white"
                              : isAnswered
                                ? "border-success/40 bg-success/10 text-success"
                                : "border-hairline bg-surface-sunken text-muted",
                          )}
                        >
                          {idx + 1}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Accessible inline Submit confirmation dialog */}
            {confirmOpen && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="submit-confirm-title">
                <button
                  type="button"
                  aria-label="Cancel submit"
                  onClick={() => setConfirmOpen(false)}
                  className="absolute inset-0 bg-ink-950/50 backdrop-blur-sm"
                />
                <div className="card relative z-10 w-full max-w-md space-y-4 p-6 shadow-2xl">
                  <h3 id="submit-confirm-title" className="text-h3 font-extrabold text-foreground">
                    Submit your mock?
                  </h3>
                  <p className="text-body-sm text-muted">
                    You answered <strong className="text-foreground">{answeredCount}</strong> of{" "}
                    <strong className="text-foreground">{activeSitting.questions.length}</strong>{" "}
                    questions.
                    {unansweredOnSubmit > 0
                      ? ` ${unansweredOnSubmit} unanswered question${unansweredOnSubmit === 1 ? "" : "s"} will be marked blank.`
                      : " Every question has a saved answer."}
                  </p>
                  <div className="flex flex-wrap justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setConfirmOpen(false)}
                      className="btn-secondary min-h-[44px]"
                    >
                      Keep working
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void submitAttempt(activeSitting.attemptId)}
                      className="btn-primary min-h-[44px]"
                    >
                      {busy && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
                      Yes, submit mock
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {/* RESULTS / WORKED REVIEW VIEW */}
        {review && (
          <section className="space-y-6" aria-label="Worked mock results">
            <div className="card space-y-5 p-6 text-center sm:p-8">
              <div className="flex flex-col items-center gap-4">
                <Badge tone="neutral">
                  {review.contentLabel}
                </Badge>
                <span className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-brand/10 text-brand">
                  <Trophy size={30} aria-hidden="true" />
                </span>
              </div>
              <div>
                <h2 className="text-h2 font-extrabold text-foreground nums-tabular">
                  {review.correctCount} of {review.totalQuestions} correct ({review.percentage}%)
                </h2>
                <p className="mt-2 text-body-sm text-muted nums-tabular">
                  {review.correctCount} right · {review.incorrectCount} wrong ·{" "}
                  {review.unansweredCount} blank
                  {review.expiredAutoSubmit ? " · Auto-submitted when time ended" : ""}
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setReview(null)
                    setActiveSitting(null)
                    setBanner(null)
                  }}
                  className="btn-primary min-h-[44px]"
                >
                  Back to mock setup
                </button>
              </div>
            </div>

            {/* Per-subject breakdown */}
            <div className="card space-y-4 p-4 sm:p-6">
              <h3 className="text-h4 font-bold text-foreground">Score by subject</h3>
              <ul className="space-y-3">
                {review.bySubject.map((subj) => (
                  <li key={subj.subject} className="space-y-1.5">
                    <div className="flex items-center justify-between text-body-sm">
                      <span className="font-semibold text-foreground">{subj.subjectLabel}</span>
                      <span className="font-bold text-muted nums-tabular">
                        {subj.correct}/{subj.total} ({subj.percentage}%)
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-sunken">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all",
                          subj.percentage >= 70
                            ? "bg-success"
                            : subj.percentage >= 40
                              ? "bg-warn"
                              : "bg-danger",
                        )}
                        style={{ width: `${subj.percentage}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            {/* Worked review items */}
            <div className="space-y-4">
              <h3 className="text-h3 font-extrabold text-foreground">Worked review</h3>
              <ul className="space-y-3">
                {review.items.map((item, idx) => (
                  <li
                    key={item.id}
                    className={cn(
                      "card space-y-3 p-4 sm:p-5",
                      item.isCorrect ? "border-success/35" : "border-danger/35",
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-caption font-bold text-subtle">
                          Q{idx + 1} · {item.subjectLabel} · {item.topicTitle}
                        </p>
                        <h4 className="mt-1 text-body-sm font-bold text-foreground">
                          {item.text}
                        </h4>
                      </div>
                      {item.isCorrect ? (
                        <CheckCircle2 size={20} className="shrink-0 text-success" aria-label="Correct" />
                      ) : (
                        <XCircle size={20} className="shrink-0 text-danger" aria-label="Incorrect" />
                      )}
                    </div>

                    <p className="text-caption text-muted">
                      Your answer:{" "}
                      <strong className="uppercase text-foreground">
                        {item.selectedOption
                          ? `${item.selectedOption}: ${item.options[item.selectedOption]}`
                          : "Blank"}
                      </strong>
                      {" · "}Correct answer:{" "}
                      <strong className="uppercase text-success">
                        {item.correctOption}: {item.options[item.correctOption]}
                      </strong>
                    </p>

                    <div className="rounded-lg bg-surface-sunken p-3 text-caption leading-relaxed text-muted">
                      <strong className="text-foreground">Worked explanation:</strong>{" "}
                      {item.explanation}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}
      </main>
    </div>
  )
}
