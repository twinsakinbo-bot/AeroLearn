"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import {
  BookOpen,
  Calculator,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Grid,
  Loader2,
  Trophy,
  X,
  XCircle,
} from "lucide-react"

import { ExamCalculator } from "@/components/mock-exams/ExamCalculator"
import { Badge } from "@/components/ui/badge"
import type {
  ClientSittingView,
  SittingReviewResult,
} from "@/lib/mock-sitting-engine"
import type { OptionKey } from "@/lib/mock-sitting-fixtures"
import { cn } from "@/lib/utils"
import { ReportMistakeButton } from "@/components/ui/report-mistake-button"

const OPTION_LETTERS: readonly OptionKey[] = ["a", "b", "c", "d"]

function formatClock(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds))
  const h = Math.floor(clamped / 3600)
  const m = Math.floor((clamped % 3600) / 60)
  const s = clamped % 60
  const mm = String(m).padStart(2, "0")
  const ss = String(s).padStart(2, "0")
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

export interface StagedMockRunnerProps {
  activeSitting: ClientSittingView | null
  review: SittingReviewResult | null
  busy: boolean
  onSaveAnswer: (attemptId: string, questionId: string, option: OptionKey) => Promise<void>
  /** Resolves `true` when the sitting was submitted, `false` when the request
   *  failed (the page shows its own banner), so the runner can retry. */
  onSubmit: (attemptId: string, finalAnswers: Record<string, OptionKey>) => Promise<boolean>
  onCloseReview: () => void
}

export function StagedMockRunner({
  activeSitting,
  review,
  busy,
  onSaveAnswer,
  onSubmit,
  onCloseReview,
}: StagedMockRunnerProps) {
  const [answers, setAnswers] = useState<Record<string, OptionKey>>({})
  const [currentIndex, setCurrentIndex] = useState(0)
  const [remainingSeconds, setRemainingSeconds] = useState(0)
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle")
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [calcOpen, setCalcOpen] = useState(false)
  /* Answer that failed to save, so "Retry save" can resend exactly that pick. */
  const [failedPick, setFailedPick] = useState<{ questionId: string; option: OptionKey } | null>(null)
  /* Auto-submit bookkeeping: retry once on failure, never more. */
  const autoSubmitRef = useRef<{ attemptId: string; tries: number; inFlight: boolean } | null>(null)
  const answersRef = useRef<Record<string, OptionKey>>({})

  useEffect(() => {
    if (!activeSitting) return
    const nextAnswers = { ...activeSitting.savedAnswers }
    answersRef.current = nextAnswers
    setAnswers(nextAnswers)
    setRemainingSeconds(activeSitting.remainingSeconds)
    setCurrentIndex(0)
    setSaveState("idle")
    setDrawerOpen(false)
    setConfirmOpen(false)
    setCalcOpen(false)
    setFailedPick(null)
    autoSubmitRef.current = null
  }, [activeSitting])

  useEffect(() => {
    if (!activeSitting) return
    const expiresMs = Date.parse(activeSitting.expiresAtIso)
    let cancelled = false
    const tick = () => {
      const next = Math.max(0, Math.ceil((expiresMs - Date.now()) / 1_000))
      setRemainingSeconds(next)
      if (next !== 0 || cancelled) return
      const attemptId = activeSitting.attemptId
      let state = autoSubmitRef.current
      if (!state || state.attemptId !== attemptId) {
        state = { attemptId, tries: 0, inFlight: false }
        autoSubmitRef.current = state
      }
      if (state.inFlight || state.tries >= 2) return
      state.inFlight = true
      state.tries += 1
      /* ok === false: the next tick retries once (tries < 2). ok === true: the
         page has swapped in the review, which unmounts this timer. */
      void onSubmit(attemptId, answersRef.current)
        .catch(() => false)
        .finally(() => {
          if (autoSubmitRef.current) autoSubmitRef.current.inFlight = false
        })
    }
    tick()
    const timer = window.setInterval(tick, 1_000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [activeSitting, onSubmit])

  const answeredCount = useMemo(() => {
    if (!activeSitting) return 0
    return activeSitting.questions.filter((q) => Boolean(answers[q.id])).length
  }, [activeSitting, answers])

  const handlePick = async (questionId: string, option: OptionKey) => {
    if (!activeSitting) return
    const merged = { ...answersRef.current, [questionId]: option }
    answersRef.current = merged
    setAnswers(merged)
    setSaveState("saving")
    try {
      await onSaveAnswer(activeSitting.attemptId, questionId, option)
      setFailedPick(null)
      setSaveState("saved")
    } catch {
      setFailedPick({ questionId, option })
      setSaveState("error")
    }
  }

  const retrySave = () => {
    if (!activeSitting || !failedPick) return
    void handlePick(failedPick.questionId, failedPick.option)
  }

  if (review) {
    return (
      <section className="space-y-6" aria-label="Worked mock results">
        <div className="card space-y-5 p-6 text-center sm:p-8">
          <div className="flex flex-col items-center gap-4">
            <Badge tone="neutral">{review.contentLabel}</Badge>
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
            <p className="mt-1 text-caption font-semibold text-success">
              Result saved to your account and Progress page.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <button type="button" onClick={onCloseReview} className="btn-secondary min-h-[44px]">
              Back to mock exams
            </button>
            <Link href="/app/progress" className="btn-primary min-h-[44px]">
              View your progress
            </Link>
          </div>
        </div>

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
                    <h4 className="mt-1 text-body-sm font-bold text-foreground">{item.text}</h4>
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
                <div className="pt-1">
                  <ReportMistakeButton
                    contentType="mock_question"
                    contentId={item.id}
                    subject={item.subjectLabel}
                    contextLabel={`Q${idx + 1} · ${item.subjectLabel}`}
                    compact
                  />
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>
    )
  }

  if (!activeSitting) return null
  const currentQuestion = activeSitting.questions[currentIndex]
  if (!currentQuestion) return null
  const unansweredOnSubmit = activeSitting.questions.length - answeredCount

  return (
    <section className="space-y-4" aria-label="Active timed mock">
      <div className="card sticky top-2 z-20 flex flex-wrap items-center justify-between gap-2.5 p-3 sm:p-4">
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
                  ? "Not saved"
                  : ""}
          </span>
          {saveState === "error" && failedPick && (
            <button
              type="button"
              onClick={retrySave}
              className="min-h-[44px] rounded-lg border border-danger/40 bg-danger/[0.08] px-3 text-caption font-bold text-danger"
            >
              Retry save
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={calcOpen}
            onClick={() => setCalcOpen((open) => !open)}
            className={cn(
              "btn-secondary min-h-[44px] px-3",
              calcOpen && "border-brand bg-brand/[0.08] text-brand",
            )}
          >
            <Calculator size={16} aria-hidden="true" />
            <span>{activeSitting.board === "JAMB" ? "Calculator" : "Scientific calc"}</span>
          </button>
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

      {activeSitting.sections.length > 1 && (
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Exam sections">
          {activeSitting.sections.map((section) => {
            const active =
              currentIndex >= section.startIndex && currentIndex < section.endIndexExclusive
            const yearSuffix =
              typeof section.selectedYear === "number" ? ` · ${section.selectedYear}` : ""
            return (
              <button
                key={section.subject}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCurrentIndex(section.startIndex)}
                className={cn(
                  "min-h-[44px] rounded-lg border px-3.5 text-caption font-bold transition-colors",
                  active
                    ? "border-brand bg-brand/[0.08] text-brand"
                    : "border-hairline bg-surface text-muted hover:text-foreground",
                )}
              >
                {section.label}
                {yearSuffix}
              </button>
            )
          })}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_18rem]">
        <div className="card space-y-5 p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="brand">
                <BookOpen size={12} aria-hidden="true" />
                {currentQuestion.subjectLabel}
              </Badge>
              <Badge tone="neutral">
                {typeof currentQuestion.year === "number"
                  ? `${activeSitting.board} · ${currentQuestion.year}`
                  : activeSitting.contentLabel}
              </Badge>
            </div>
            <span className="text-caption font-bold text-muted nums-tabular">
              Question {currentIndex + 1} of {activeSitting.questions.length}
            </span>
          </div>

          {currentQuestion.passage && (
            <aside className="rounded-lg border border-hairline bg-surface-sunken p-4">
              <p className="mb-1.5 text-overline uppercase text-subtle">Reading passage</p>
              <p className="text-body-sm leading-relaxed text-foreground">
                {currentQuestion.passage.text}
              </p>
            </aside>
          )}

          <h2 className="text-h4 font-bold leading-snug text-foreground">{currentQuestion.text}</h2>

          <ul className="space-y-2.5">
            {OPTION_LETTERS.map((letter) => {
              const selected = answers[currentQuestion.id] === letter
              return (
                <li key={letter}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => void handlePick(currentQuestion.id, letter)}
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
                        selected ? "bg-brand text-white" : "bg-surface-sunken text-muted",
                      )}
                    >
                      {letter}
                    </span>
                    <span className="min-w-0 flex-1 text-body-sm font-medium text-foreground">
                      {currentQuestion.options[letter]}
                    </span>
                    {selected && <Check size={16} className="shrink-0 text-brand" aria-hidden="true" />}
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
                setCurrentIndex((idx) => Math.min(activeSitting.questions.length - 1, idx + 1))
              }
              className="btn-primary min-h-[44px]"
            >
              Next
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>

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

      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Question navigator"
        >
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

      {confirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="staged-submit-confirm-title"
        >
          <button
            type="button"
            aria-label="Cancel submit"
            onClick={() => setConfirmOpen(false)}
            className="absolute inset-0 bg-ink-950/50 backdrop-blur-sm"
          />
          <div className="card relative z-10 w-full max-w-md space-y-4 p-6 shadow-2xl">
            <h3 id="staged-submit-confirm-title" className="text-h3 font-extrabold text-foreground">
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
                onClick={() => {
                  setConfirmOpen(false)
                  void onSubmit(activeSitting.attemptId, answersRef.current)
                }}
                className="btn-primary min-h-[44px]"
              >
                {busy && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
                Yes, submit mock
              </button>
            </div>
          </div>
        </div>
      )}
      <ExamCalculator
        board={activeSitting.board}
        open={calcOpen}
        onClose={() => setCalcOpen(false)}
      />
    </section>
  )
}
