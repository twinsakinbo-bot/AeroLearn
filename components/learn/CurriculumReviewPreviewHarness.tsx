"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Compass,
  ExternalLink,
  FlaskConical,
  Info,
  Lightbulb,
  RotateCcw,
  Sparkles,
  TrendingDown,
  XCircle,
} from "lucide-react"

import { PreviewNavBar } from "@/components/preview/PreviewNavBar"
import { Badge } from "@/components/ui/badge"
import { Logo } from "@/components/ui/logo"
import { ProgressBar } from "@/components/ui/progress-bar"
import { ThemeToggle } from "@/components/ui/theme-toggle"
import {
  CURRICULUM_SUBJECT_COVERAGE,
  ROLLOUT_LESSONS,
  type QuickCheckOption,
} from "@/lib/curriculum-catalog"
import {
  MIN_TOPIC_EVIDENCE,
  analyzeTopicPerformance,
  type TopicAttemptRecord,
} from "@/lib/weak-topic-engine"
import { cn } from "@/lib/utils"

const STORAGE_KEY = "aerolearn-curriculum-preview-v1"
const OPTION_LETTERS: readonly QuickCheckOption[] = ["A", "B", "C", "D"]

interface PersistedState {
  activeLessonId: string
  completedLessonIds: string[]
  answersByQuestionId: Record<string, QuickCheckOption>
}

export function CurriculumReviewPreviewHarness() {
  const [activeLessonId, setActiveLessonId] = useState<string>(ROLLOUT_LESSONS[1].id) // Start on Mathematics
  const [completedLessonIds, setCompletedLessonIds] = useState<string[]>([])
  const [answersByQuestionId, setAnswersByQuestionId] = useState<Record<string, QuickCheckOption>>({})
  const [hydrated, setHydrated] = useState(false)

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedState>
        if (
          typeof parsed.activeLessonId === "string" &&
          ROLLOUT_LESSONS.some((l) => l.id === parsed.activeLessonId)
        ) {
          setActiveLessonId(parsed.activeLessonId)
        }
        if (Array.isArray(parsed.completedLessonIds)) {
          setCompletedLessonIds(
            parsed.completedLessonIds.filter((id): id is string => typeof id === "string"),
          )
        }
        if (
          parsed.answersByQuestionId &&
          typeof parsed.answersByQuestionId === "object" &&
          !Array.isArray(parsed.answersByQuestionId)
        ) {
          const clean: Record<string, QuickCheckOption> = {}
          for (const [key, val] of Object.entries(parsed.answersByQuestionId)) {
            if (val === "A" || val === "B" || val === "C" || val === "D") {
              clean[key] = val
            }
          }
          setAnswersByQuestionId(clean)
        }
      }
    } catch {
      // Ignore blocked storage.
    } finally {
      setHydrated(true)
    }
  }, [])

  useEffect(() => {
    if (!hydrated) return
    try {
      const payload: PersistedState = {
        activeLessonId,
        completedLessonIds,
        answersByQuestionId,
      }
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
    } catch {
      // Ignore blocked storage.
    }
  }, [activeLessonId, completedLessonIds, answersByQuestionId, hydrated])

  const activeLesson =
    ROLLOUT_LESSONS.find((lesson) => lesson.id === activeLessonId) ?? ROLLOUT_LESSONS[0]
  const isCompleted = completedLessonIds.includes(activeLesson.id)

  const attempts = useMemo<TopicAttemptRecord[]>(() => {
    const out: TopicAttemptRecord[] = []
    for (const lesson of ROLLOUT_LESSONS) {
      for (const question of lesson.quickCheck) {
        const chosen = answersByQuestionId[question.id]
        if (chosen) {
          out.push({
            topicId: question.topicId,
            isCorrect: chosen === question.correctOption,
          })
        }
      }
    }
    return out
  }, [answersByQuestionId])

  const recommendations = useMemo(
    () => analyzeTopicPerformance(attempts, ROLLOUT_LESSONS),
    [attempts],
  )

  const weakRecommendations = recommendations.filter((row) => row.status === "weak")
  const unmappedSubjects = CURRICULUM_SUBJECT_COVERAGE.filter(
    (entry) => entry.status === "not_yet_mapped",
  )

  const handlePickOption = (questionId: string, option: QuickCheckOption) => {
    setAnswersByQuestionId((prev) => ({ ...prev, [questionId]: option }))
  }

  const handleToggleComplete = () => {
    setCompletedLessonIds((prev) =>
      prev.includes(activeLesson.id)
        ? prev.filter((id) => id !== activeLesson.id)
        : [...prev, activeLesson.id],
    )
  }

  const handleResetProgress = () => {
    setCompletedLessonIds([])
    setAnswersByQuestionId({})
  }

  return (
    <div className="min-h-screen bg-background">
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
        <PreviewNavBar active="curriculum-and-review" />

        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="eyebrow mb-2">Curriculum preview · Live site unchanged</p>
            <h1 className="text-h1 text-foreground">Starter lessons &amp; weak-topic review</h1>
            <p className="mt-2 max-w-prose text-body text-muted">
              Each starter lesson links directly to its syllabus objective, includes worked steps
              and a 3-question quick check, and feeds your revision list only after{" "}
              {MIN_TOPIC_EVIDENCE} answered questions per topic.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <span className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-hairline bg-surface px-3 text-caption font-bold text-foreground nums-tabular">
              <BookOpen size={14} className="shrink-0 text-brand" aria-hidden="true" />
              {completedLessonIds.length} of {ROLLOUT_LESSONS.length} rollout lessons done
            </span>
            <button
              type="button"
              onClick={handleResetProgress}
              className="btn-secondary min-h-[44px] text-caption"
            >
              <RotateCcw size={14} aria-hidden="true" />
              Reset progress
            </button>
          </div>
        </div>

        {/* Subject switcher for approved starter lessons */}
        <section aria-label="Rollout lesson subjects" className="flex flex-wrap gap-2">
          {ROLLOUT_LESSONS.map((lesson) => {
            const active = lesson.id === activeLesson.id
            const done = completedLessonIds.includes(lesson.id)
            return (
              <button
                key={lesson.id}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveLessonId(lesson.id)}
                className={cn(
                  "inline-flex min-h-[44px] items-center gap-2 rounded-lg border-2 px-4 text-body-sm font-bold transition-colors",
                  active
                    ? "border-brand bg-brand/[0.08] text-brand"
                    : "border-hairline bg-surface text-foreground hover:bg-surface-hover",
                )}
              >
                {done && <CheckCircle2 size={15} className="text-success" aria-hidden="true" />}
                <span>{lesson.subject}</span>
              </button>
            )
          })}
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_21rem]">
          {/* Active lesson */}
          <article className="card space-y-6 p-4 sm:p-6">
            <div className="space-y-3 border-b border-hairline pb-5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="success">
                  <CheckCircle2 size={12} aria-hidden="true" />
                  Approved starter lesson
                </Badge>
                <Badge tone="neutral">Original syllabus-aligned practice</Badge>
                <Badge tone="brand">{activeLesson.readingMinutes} min read</Badge>
              </div>
              <h2 className="text-h2 font-extrabold text-foreground">{activeLesson.topicTitle}</h2>
              <p className="text-body-sm text-muted">{activeLesson.summary}</p>

              {/* Provenance details */}
              <div className="rounded-lg border border-hairline bg-surface-sunken p-3.5 text-caption text-muted">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <strong className="text-foreground">Source:</strong>
                  <a
                    href={activeLesson.provenance.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="link-inline inline-flex items-center gap-1"
                  >
                    {activeLesson.provenance.sourceLabel}
                    <ExternalLink size={12} aria-hidden="true" />
                  </a>
                  <span>·</span>
                  <span>{activeLesson.provenance.pageRef}</span>
                </div>
                <p className="mt-1">
                  <strong className="text-foreground">Objective:</strong>{" "}
                  {activeLesson.provenance.objective}
                </p>
                <p className="mt-1">
                  <strong className="text-foreground">Class fit:</strong>{" "}
                  {activeLesson.provenance.nerdcClassFit} · Checked{" "}
                  {activeLesson.provenance.retrievedAt}
                </p>
              </div>
            </div>

            {/* Key ideas */}
            <section className="space-y-2.5" aria-labelledby="key-ideas-heading">
              <h3 id="key-ideas-heading" className="text-h4 font-bold text-foreground">
                Key ideas
              </h3>
              <ul className="space-y-2 text-body-sm text-foreground">
                {activeLesson.conceptPoints.map((point) => (
                  <li key={point} className="flex items-start gap-2.5">
                    <span
                      aria-hidden="true"
                      className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand"
                    />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </section>

            {/* Worked example */}
            <section
              aria-labelledby="worked-example-heading"
              className="rounded-xl border border-brand/25 bg-brand/[0.04] p-4 sm:p-5"
            >
              <div className="mb-3 flex items-center gap-2">
                <Lightbulb size={18} className="shrink-0 text-accent" aria-hidden="true" />
                <h3 id="worked-example-heading" className="text-h4 font-bold text-foreground">
                  Worked example
                </h3>
              </div>
              <p className="text-body-sm font-medium text-foreground">
                {activeLesson.workedExample.prompt}
              </p>
              <ol className="mt-3 space-y-2">
                {activeLesson.workedExample.steps.map((step, idx) => (
                  <li key={step.label} className="flex items-start gap-2.5 text-body-sm">
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-bold text-white">
                      {idx + 1}
                    </span>
                    <span className="text-foreground">
                      <strong>{step.label}:</strong> {step.detail}
                    </span>
                  </li>
                ))}
              </ol>
              <p className="mt-3 rounded-lg bg-surface px-3.5 py-2 text-body-sm font-extrabold text-brand">
                Answer: {activeLesson.workedExample.finalAnswer}
              </p>
            </section>

            {/* Common mistake */}
            <section
              aria-labelledby="mistake-heading"
              className="rounded-xl border border-warn/35 bg-warn/[0.06] p-4"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle size={18} className="mt-0.5 shrink-0 text-warn" aria-hidden="true" />
                <div className="space-y-1 text-body-sm">
                  <h3 id="mistake-heading" className="font-bold text-foreground">
                    Common mistake to avoid
                  </h3>
                  <p className="text-foreground">{activeLesson.commonMistake.trap}</p>
                  <p className="text-muted">
                    <strong className="text-foreground">Tip:</strong>{" "}
                    {activeLesson.commonMistake.fix}
                  </p>
                </div>
              </div>
            </section>

            {/* Interactive 3-question Quick Check */}
            <section className="space-y-4 border-t border-hairline pt-5" aria-labelledby="qc-heading">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 id="qc-heading" className="text-h4 font-bold text-foreground">
                  Quick check (3 questions)
                </h3>
                <span className="text-caption font-semibold text-muted nums-tabular">
                  {
                    activeLesson.quickCheck.filter((q) => Boolean(answersByQuestionId[q.id])).length
                  }{" "}
                  of {activeLesson.quickCheck.length} answered
                </span>
              </div>

              <div className="space-y-4">
                {activeLesson.quickCheck.map((question, qIdx) => {
                  const chosen = answersByQuestionId[question.id]
                  const isCorrect = chosen === question.correctOption
                  return (
                    <div
                      key={question.id}
                      className="rounded-xl border border-hairline bg-surface-sunken/60 p-4 space-y-3"
                    >
                      <p className="text-body-sm font-bold text-foreground">
                        {qIdx + 1}. {question.prompt}
                      </p>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {OPTION_LETTERS.map((letter) => {
                          const picked = chosen === letter
                          const right = letter === question.correctOption
                          return (
                            <button
                              key={letter}
                              type="button"
                              aria-pressed={picked}
                              onClick={() => handlePickOption(question.id, letter)}
                              className={cn(
                                "flex min-h-[44px] items-center gap-2.5 rounded-lg border-2 px-3 py-2 text-left text-body-sm transition-colors",
                                chosen && right
                                  ? "border-success bg-success/10 text-foreground"
                                  : picked && !right
                                    ? "border-danger bg-danger/10 text-foreground"
                                    : picked
                                      ? "border-brand bg-brand/[0.08] text-foreground"
                                      : "border-hairline bg-surface text-foreground hover:bg-surface-hover",
                              )}
                            >
                              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-surface-sunken text-caption font-bold">
                                {letter}
                              </span>
                              <span className="min-w-0 flex-1">{question.options[letter]}</span>
                              {chosen && right && (
                                <CheckCircle2 size={16} className="shrink-0 text-success" aria-hidden="true" />
                              )}
                              {picked && !right && (
                                <XCircle size={16} className="shrink-0 text-danger" aria-hidden="true" />
                              )}
                            </button>
                          )
                        })}
                      </div>

                      {chosen && (
                        <p
                          role="status"
                          className={cn(
                            "rounded-lg border px-3 py-2 text-caption",
                            isCorrect
                              ? "border-success/35 bg-success/[0.08] text-foreground"
                              : "border-danger/35 bg-danger/[0.08] text-foreground",
                          )}
                        >
                          <strong className={isCorrect ? "text-success" : "text-danger"}>
                            {isCorrect ? "Correct:" : `Answer is ${question.correctOption}:`}
                          </strong>{" "}
                          {question.explanation}
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>
            </section>

            {/* AI tutor paused notice */}
            <div className="flex items-start gap-2.5 rounded-lg border border-hairline bg-surface-sunken p-3.5 text-caption text-muted">
              <Sparkles size={16} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
              <span>
                <strong className="text-foreground">Lesson AI tutor is paused in this preview.</strong>{" "}
                No live AI calls or billing happen here. Worked examples and quick checks work completely offline.
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
              <button
                type="button"
                onClick={handleToggleComplete}
                aria-pressed={isCompleted}
                className={cn(
                  "min-h-[44px]",
                  isCompleted ? "btn-secondary" : "btn-primary",
                )}
              >
                <CheckCircle2 size={16} aria-hidden="true" />
                {isCompleted ? "Completed (undo)" : "Mark lesson complete"}
              </button>
              <span className="text-caption text-muted">
                Saved in this browser tab across reload.
              </span>
            </div>
          </article>

          {/* Evidence-based revision sidebar */}
          <aside className="space-y-4">
            <section className="card space-y-4 p-4 sm:p-5" aria-labelledby="revise-next-heading">
              <div className="flex items-center gap-2">
                {weakRecommendations.length > 0 ? (
                  <TrendingDown size={18} className="shrink-0 text-danger" aria-hidden="true" />
                ) : (
                  <Compass size={18} className="shrink-0 text-brand" aria-hidden="true" />
                )}
                <h2 id="revise-next-heading" className="text-h4 font-bold text-foreground">
                  What to revise next
                </h2>
              </div>
              <p className="text-caption text-muted">
                We only flag a topic as weak after at least {MIN_TOPIC_EVIDENCE} answered questions,
                and always show why it was suggested.
              </p>

              <ul className="space-y-3">
                {recommendations.map((row) => (
                  <li
                    key={row.topicId}
                    className="space-y-2 rounded-lg border border-hairline bg-surface-sunken/70 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-caption font-extrabold text-foreground">
                        {row.subject}
                      </span>
                      <Badge
                        tone={
                          row.status === "weak"
                            ? "danger"
                            : row.status === "moderate"
                              ? "warn"
                              : row.status === "strong"
                                ? "success"
                                : "neutral"
                        }
                      >
                        {row.statusLabel}
                      </Badge>
                    </div>
                    <p className="text-caption text-muted">{row.reason}</p>
                    {row.status !== "insufficient_evidence" && (
                      <ProgressBar
                        value={row.accuracy}
                        max={100}
                        size="sm"
                        tone={
                          row.status === "strong"
                            ? "success"
                            : row.status === "moderate"
                              ? "warn"
                              : "danger"
                        }
                        valueLabel={`${row.accuracy}%`}
                        ariaLabel={`${row.subject} quick-check accuracy`}
                      />
                    )}
                    {row.recommendedLessonId && row.recommendedLessonId !== activeLesson.id && (
                      <button
                        type="button"
                        onClick={() => setActiveLessonId(row.recommendedLessonId!)}
                        className="link-inline min-h-[44px] text-caption"
                      >
                        Open {row.subject} lesson
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>

            {/* Unmapped subjects honest notice */}
            <section className="card space-y-3 p-4 sm:p-5" aria-labelledby="coming-soon-heading">
              <div className="flex items-center gap-2">
                <Info size={16} className="shrink-0 text-subtle" aria-hidden="true" />
                <h2 id="coming-soon-heading" className="text-body-sm font-bold text-foreground">
                  Coming soon (not yet mapped)
                </h2>
              </div>
              <p className="text-caption text-muted">
                These subjects can still be saved in your profile, and we will add mapped starter
                lessons once their syllabus checks are complete.
              </p>
              <ul className="flex flex-wrap gap-2">
                {unmappedSubjects.map((item) => (
                  <li key={item.subject} className="badge-neutral">
                    {item.subject}
                  </li>
                ))}
              </ul>
            </section>
          </aside>
        </div>
      </main>
    </div>
  )
}
