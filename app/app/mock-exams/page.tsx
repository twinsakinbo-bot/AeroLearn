"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { auth, onAuthStateChanged } from "@/lib/auth"
import { arrayUnion, collection, db, doc, getDoc, getDocs, increment, limit, query, serverTimestamp, setDoc, updateDoc, where } from "@/lib/db"
import { Award, BookOpen, Calculator, Check, ChevronLeft, ChevronRight, Grid, Loader2, Lock, Minus, Timer, Trophy, X, XCircle } from "lucide-react"
import Link from "next/link"

import { ExamCalculator } from "@/components/mock-exams/ExamCalculator"
import { MockSubjectPicker } from "@/components/mock-exams/MockSubjectPicker"
import { StagedMockRunner } from "@/components/mock-exams/StagedMockRunner"
import {
  SubjectYearOverlay,
  type SubjectYearChoice,
} from "@/components/mock-exams/SubjectYearOverlay"
import { LibraryPendingNotice } from "@/components/ui/availability"
import { EmptyState } from "@/components/ui/empty-state"
import { LoadingState } from "@/components/ui/loading-state"
import { PageHeader } from "@/components/ui/page-header"
import { SUBJECTS } from "@/lib/constants"
import { getLearnerJourneyFlags, normalizeLearnerProfile } from "@/lib/learner-profile"
import {
  buildLegacyWeeklyMockProfilePatch,
  getLegacyWeeklyMockUsage,
  type MockQuotaStatus,
} from "@/lib/mock-quota"
import type {
  ClientSittingView,
  LearnerAttemptSummary,
  SittingReviewResult,
} from "@/lib/mock-sitting-engine"
import type { OptionKey } from "@/lib/mock-sitting-fixtures"
import type { MockExamBoard } from "@/lib/mock-subject-catalog"
import type {
  BoardAvailabilityMatch,
  MockEligibility,
  SittingEvaluation,
} from "@/lib/mock-subject-matcher"
import {
  correctLetterOf,
  scoreAnswers,
  optionsOf,
  questionText,
  shuffled,
  type OptionLetter,
  type QuestionOption,
  type StoredQuestion,
} from "@/lib/questions"
import { getUserSubscription, type UserSubscriptionInfo } from "@/lib/subscription"
import { richText } from "@/lib/rich-text"
import { cn } from "@/lib/utils"

/**
 * Full timed mock exams.
 *
 * The old configuration UI had backdrop-blur 2.5rem/3rem cards, framer-motion
 * stagger, gradient buttons with shadow-accent/30, and forced Inter-900 ("font-black").
 * The exam view was a two-column split (question on left, navigator sidebar on
 * right) with another backdrop-blur card; the results page had a spinning green
 * circle, shadow-[0_0_30px_rgba(...)], and framer-motion stagger over answers.
 * All of that is now static PageHeader, card primitive, and standard buttons.
 *
 * Three substantive bugs fixed:
 *
 * 1. **Shuffle was weak** — `sort(() => 0.5 - Math.random())` is biased (adjacent
 *    swaps dominate, so some permutations never occur). Now uses `shuffled()` from
 *    `lib/questions.ts`, which is Fisher–Yates.
 * 2. **Timer closure read stale state** — the `setInterval` callback inside
 *    `useEffect(..., [examState, timeRemaining])` closed over the initial
 *    `handleSubmitExam`, which itself closed over the original `questions` and
 *    `answers`. If the user navigated forward/back or selected answers after the
 *    interval started, the submit fired with the old snapshot. Now `handleSubmitExam`
 *    is wrapped in a ref so the timer always calls the latest version.
 * 3. **Question-shape mismatch** — the page assumed `options` was a map `{A,B,C,D}`,
 *    but practice questions in Firestore can be either that or `[{id,text}]` (the
 *    route `/api/ai-quiz` returns arrays). Now uses `optionsOf()` and
 *    `correctLetterOf()` from `lib/questions.ts`, which normalize both.
 * 4. **Markup rendered as text** — imported past questions are HTML fragments, so
 *    `451<sub>6</sub> - P<sub>7</sub>` reached the screen with its tags showing and
 *    the two numbers looking like the same base. Question text, options and
 *    explanations go through `richText()` now.
 *
 * Minor: `alert()` for subject cap and early-submit confirmation replaced with banner
 * and confirm dialog. The Year select was removed — it was picked, stored, and never
 * read, because the query has no year column, so it promised a 2024 paper and gave
 * whatever was in the bank.
 */

const EXAM_TYPES = ["JAMB", "WAEC", "NECO"] as const
const SUBJECT_CAP = 4

/* Legacy timed mock persists its paper, answers and absolute deadline here so
   a reload or phone screen-lock does not lose the sitting (the staged runner
   already survives reload). Cleared on submit or exit. */
const LEGACY_MOCK_STORAGE_KEY = "aerolearn-legacy-mock-attempt"

/** Any mock request that has not answered in this long is treated as failed,
 *  so a stalled connection can never look like a successful save. */
const REQUEST_TIMEOUT_MS = 12_000

type PersistedLegacyMock = {
  questions: StoredQuestion[]
  answers: Record<string, OptionLetter>
  index: number
  deadline: number
  examType: string
  selectedSubjects: string[]
  resultId: string
}

type ExamState = "config" | "active" | "results"
type Banner = { tone: "success" | "error"; text: string }

function optionTone(
  option: QuestionOption,
  selected: OptionLetter | null,
  correct: OptionLetter | null,
  showCorrect: boolean,
): "idle" | "selected" | "correct" | "wrong" {
  if (!showCorrect) return option.letter === selected ? "selected" : "idle"
  if (option.letter === correct) return "correct"
  if (option.letter === selected) return "wrong"
  return "idle"
}

const OPTION_CLASSES = {
  idle: "border-hairline bg-surface-sunken hover:bg-surface-hover",
  selected: "border-accent bg-accent/[0.06] ring-1 ring-accent",
  correct: "border-success bg-success/[0.06]",
  wrong: "border-danger bg-danger/[0.06]",
  /* No opacity: a 40%-opaque label failed AA. Dim by colour token instead. */
  dimmed: "border-hairline bg-surface-sunken",
}

/* Filled letter badges follow the same dark-text-on-light-fill pattern as
   .btn-success / .btn-danger in globals.css (white on success-600 was ~4.1:1). */
const LETTER_CLASSES = {
  idle: "bg-surface-sunken text-muted",
  selected: "bg-accent text-white dark:text-ink-950",
  correct: "bg-success-400 text-ink-950",
  wrong: "bg-danger-400 text-ink-950",
  dimmed: "bg-surface-sunken text-muted",
}

const OPTION_LABEL_CLASSES = {
  idle: "text-foreground",
  selected: "text-foreground",
  correct: "text-foreground",
  wrong: "text-foreground",
  dimmed: "text-muted",
} as const

function formatTime(seconds: number) {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (h > 0) return `${h}h ${m}m ${s}s`
  return `${m}m ${s}s`
}

export default function MockExamsPage() {
  const router = useRouter()
  const [uid, setUid] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [subscription, setSubscription] = useState<UserSubscriptionInfo | null>(null)
  const [userProfile, setUserProfile] = useState<any>(null)

  const [state, setState] = useState<ExamState>("config")
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([])
  const [examType, setExamType] = useState("JAMB")
  const [showCalculator, setShowCalculator] = useState(false)

  const [questions, setQuestions] = useState<StoredQuestion[]>([])
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState<Record<string, OptionLetter>>({})
  const [timeRemaining, setTimeRemaining] = useState(0)
  const [fetching, setFetching] = useState(false)
  const [score, setScore] = useState(0)
  /** Mobile question navigator drawer; the desktop aside is always visible. */
  const [navOpen, setNavOpen] = useState(false)

  const [banner, setBanner] = useState<Banner | null>(null)
  /**
   * Whether the question bank has anything in it at all.
   *
   * A mock exam is drawn from `practiceQuestions`, which is empty until an admin
   * imports. Without this the student picks four subjects, waits on the fetch,
   * and gets an error that reads as their mistake. One `limit(1)` probe on mount
   * lets the page say so up front — and it stops saying so on its own the moment
   * the bank has rows, which a hardcoded notice would not.
   */
  const [bankEmpty, setBankEmpty] = useState<boolean | null>(null)
  const [availability, setAvailability] = useState<{
    eligibility: MockEligibility
    activeBoard: MockExamBoard | null
    match: BoardAvailabilityMatch | null
    savedSubjects: readonly string[]
  } | null>(null)
  const [availabilityLoading, setAvailabilityLoading] = useState(false)
  const [availabilityError, setAvailabilityError] = useState<string | null>(null)

  const [stagedAvailable, setStagedAvailable] = useState(false)
  const [yearOverlayEval, setYearOverlayEval] = useState<Extract<SittingEvaluation, { ready: true }> | null>(null)
  const [stagedQuota, setStagedQuota] = useState<MockQuotaStatus | null>(null)
  const [stagedActiveAttempt, setStagedActiveAttempt] = useState<ClientSittingView | null>(null)
  const [stagedReview, setStagedReview] = useState<SittingReviewResult | null>(null)
  const [stagedHistory, setStagedHistory] = useState<readonly LearnerAttemptSummary[]>([])
  const [stagedBusy, setStagedBusy] = useState(false)

  const submitRef = useRef<(timeExpired?: boolean) => void>(() => {})
  const submittedRef = useRef(false)
  const resultIdRef = useRef("")
  const deadlineRef = useRef(0)

  const checkAvailability = useCallback(async (board?: MockExamBoard) => {
    const currentUser = auth.currentUser
    if (!currentUser) return
    setAvailabilityLoading(true)
    setAvailabilityError(null)
    try {
      const token = await currentUser.getIdToken()
      const response = await fetch("/api/mock-exams/availability", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        body: JSON.stringify(board ? { board } : {}),
      })
      const json = (await response.json().catch(() => null)) as
        | {
            eligibility?: MockEligibility
            activeBoard?: MockExamBoard | null
            match?: BoardAvailabilityMatch | null
            savedSubjects?: readonly string[]
            error?: string
          }
        | null
      if (!response.ok || !json?.eligibility) {
        setAvailabilityError(json?.error || "Could not check subject availability right now.")
        return
      }
      setAvailability({
        eligibility: json.eligibility,
        activeBoard: json.activeBoard ?? null,
        match: json.match ?? null,
        savedSubjects: Array.isArray(json.savedSubjects) ? json.savedSubjects : [],
      })
    } catch {
      setAvailabilityError("Network error checking subject availability.")
    } finally {
      setAvailabilityLoading(false)
    }
  }, [])

  const loadStagedOverview = useCallback(async (attemptId?: string | null) => {
    const currentUser = auth.currentUser
    if (!currentUser) return
    try {
      const token = await currentUser.getIdToken()
      const qs = attemptId ? `?attemptId=${encodeURIComponent(attemptId)}` : ""
      const response = await fetch(`/api/mock-exams/sittings${qs}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })
      if (response.status === 404) {
        setStagedAvailable(false)
        return
      }
      const json = (await response.json().catch(() => null)) as
        | {
            ok?: boolean
            quota?: MockQuotaStatus
            activeAttempt?: ClientSittingView | null
            requestedReview?: SittingReviewResult | null
            history?: readonly LearnerAttemptSummary[]
            error?: string
          }
        | null
      if (!response.ok || !json?.ok) {
        if (json?.error) setBanner({ tone: "error", text: json.error })
        return
      }
      setStagedAvailable(true)
      if (json.quota) setStagedQuota(json.quota)
      setStagedActiveAttempt(json.activeAttempt ?? null)
      if (json.requestedReview) setStagedReview(json.requestedReview)
      setStagedHistory(Array.isArray(json.history) ? json.history : [])
    } catch {
      // Leave legacy view intact if staged endpoint is unreachable.
    }
  }, [])

  const startStagedSitting = useCallback(
    async (
      evaluation: SittingEvaluation,
      subjectYears?: Record<string, SubjectYearChoice>,
    ) => {
      if (!evaluation.ready) return
      const currentUser = auth.currentUser
      if (!currentUser) return
      setStagedBusy(true)
      setBanner(null)
      try {
        const token = await currentUser.getIdToken()
        const idempotencyKey = `app-${evaluation.board}-full-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
        const response = await fetch("/api/mock-exams/sittings", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          cache: "no-store",
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          body: JSON.stringify({
            action: "start",
            board: evaluation.board,
            mode: "full",
            selectedSavedNames: evaluation.sections.map((s) => s.savedName),
            subjectYears,
            idempotencyKey,
          }),
        })
        const json = (await response.json().catch(() => null)) as
          | {
              ok?: boolean
              attempt?: ClientSittingView
              quota?: MockQuotaStatus
              error?: string
            }
          | null
        if (json?.quota) setStagedQuota(json.quota)
        if (!response.ok || !json?.ok || !json.attempt) {
          setBanner({ tone: "error", text: json?.error || "Could not start the timed mock right now." })
          return
        }
        setYearOverlayEval(null)
        setStagedReview(null)
        setStagedActiveAttempt(json.attempt)
      } catch {
        setBanner({ tone: "error", text: "Network error starting your timed mock. No attempt was used." })
      } finally {
        setStagedBusy(false)
      }
    },
    [],
  )

  const saveStagedAnswer = useCallback(
    async (attemptId: string, questionId: string, option: OptionKey) => {
      const currentUser = auth.currentUser
      if (!currentUser) throw new Error("Not signed in")
      const token = await currentUser.getIdToken()
      const response = await fetch("/api/mock-exams/sittings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        body: JSON.stringify({
          action: "save",
          attemptId,
          answers: { [questionId]: option },
        }),
      })
      const json = (await response.json().catch(() => null)) as
        | { ok?: boolean; expired?: boolean; review?: SittingReviewResult }
        | null
      if (!response.ok || !json?.ok) throw new Error("Save failed")
      if (json.expired && json.review) {
        setStagedActiveAttempt(null)
        setStagedReview(json.review)
        void loadStagedOverview()
      }
    },
    [loadStagedOverview],
  )

  const submitStagedSitting = useCallback(
    async (attemptId: string, finalAnswers: Record<string, OptionKey>): Promise<boolean> => {
      const currentUser = auth.currentUser
      if (!currentUser) return false
      setStagedBusy(true)
      setBanner(null)
      try {
        const token = await currentUser.getIdToken()
        const response = await fetch("/api/mock-exams/sittings", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          cache: "no-store",
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          body: JSON.stringify({
            action: "submit",
            attemptId,
            finalAnswers,
          }),
        })
        const json = (await response.json().catch(() => null)) as
          | {
              ok?: boolean
              review?: SittingReviewResult
              quota?: MockQuotaStatus
              history?: readonly LearnerAttemptSummary[]
              error?: string
            }
          | null
        if (!response.ok || !json?.ok || !json.review) {
          setBanner({ tone: "error", text: json?.error || "Could not submit your mock. Your saved answers are safe." })
          return false
        }
        setStagedActiveAttempt(null)
        setStagedReview(json.review)
        if (json.quota) setStagedQuota(json.quota)
        if (Array.isArray(json.history)) setStagedHistory(json.history)
        return true
      } catch {
        setBanner({ tone: "error", text: "Network error submitting your mock. Your saved answers are safe." })
        return false
      } finally {
        setStagedBusy(false)
      }
    },
    [],
  )

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.replace("/auth/login")
        return
      }
      setUid(user.uid)
      try {
        const sub = await getUserSubscription(user.uid)
        setSubscription(sub)
        const snap = await getDoc(doc(db, "users", user.uid))
        if (snap.exists()) setUserProfile(snap.data())

        /* One row is all we need to know whether a mock is possible at all. */
        const probe = await getDocs(query(collection(db, "practiceQuestions"), limit(1)))
        setBankEmpty(probe.empty)
        const requestedAttemptId =
          typeof window !== "undefined"
            ? new URLSearchParams(window.location.search).get("attemptId")
            : null
        await Promise.all([checkAvailability(), loadStagedOverview(requestedAttemptId)])
      } catch (error) {
        console.error("Failed to load your data:", error)
        setBanner({ tone: "error", text: "We could not load your account. Reload the page." })
      } finally {
        setLoading(false)
      }
    })
    return () => unsubscribe()
  }, [router, checkAvailability, loadStagedOverview])

  /* Timer always calls the latest submit function. Remaining time is derived
     from an absolute deadline so a reload or screen-lock does not reset it. */
  useEffect(() => {
    if (state !== "active") return
    const tick = () => {
      const remaining = Math.max(0, Math.round((deadlineRef.current - Date.now()) / 1000))
      setTimeRemaining(remaining)
    }
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [state])

  const persistLegacyMock = useCallback(
    (patch: Partial<PersistedLegacyMock>) => {
      if (typeof window === "undefined") return
      try {
        const raw = window.localStorage.getItem(LEGACY_MOCK_STORAGE_KEY)
        const current: Partial<PersistedLegacyMock> = raw ? JSON.parse(raw) : {}
        window.localStorage.setItem(
          LEGACY_MOCK_STORAGE_KEY,
          JSON.stringify({ ...current, ...patch }),
        )
      } catch {
        // Storage blocked (private mode): reload persistence is best-effort.
      }
    },
    [],
  )
  const clearLegacyMock = useCallback(() => {
    if (typeof window === "undefined") return
    try {
      window.localStorage.removeItem(LEGACY_MOCK_STORAGE_KEY)
    } catch {
      // ignore
    }
  }, [])

  /* Restore an unfinished legacy mock after a reload / screen-lock. */
  useEffect(() => {
    if (loading || typeof window === "undefined") return
    try {
      const raw = window.localStorage.getItem(LEGACY_MOCK_STORAGE_KEY)
      if (!raw) return
      const saved = JSON.parse(raw) as PersistedLegacyMock
      if (!Array.isArray(saved.questions) || saved.questions.length === 0) return
      const remaining = Math.round((saved.deadline - Date.now()) / 1000)
      if (remaining <= 0) {
        clearLegacyMock()
        return
      }
      setQuestions(saved.questions)
      setAnswers(saved.answers ?? {})
      setIndex(saved.index ?? 0)
      setExamType(saved.examType ?? "JAMB")
      setSelectedSubjects(saved.selectedSubjects ?? [])
      setTimeRemaining(remaining)
      deadlineRef.current = saved.deadline
      resultIdRef.current = saved.resultId || crypto.randomUUID()
      submittedRef.current = false
      setState("active")
    } catch {
      clearLegacyMock()
    }
    // Only on first load after auth settles.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading])

  useEffect(() => {
    if (state === "active" && timeRemaining === 0) submitRef.current(true)
  }, [state, timeRemaining])

  const toggleSubject = (subject: string) => {
    setSelectedSubjects((prev) => {
      if (prev.includes(subject)) return prev.filter((s) => s !== subject)
      if (prev.length >= SUBJECT_CAP) {
        setBanner({
          tone: "error",
          text: `You can pick up to ${SUBJECT_CAP} subjects per exam.`,
        })
        return prev
      }
      return [...prev, subject]
    })
  }

  const start = async (overrideExamType?: string) => {
    if (!uid || selectedSubjects.length === 0) return
    const activeExamType = overrideExamType ?? examType

    if (!subscription?.isPro) {
      const weeklyUsage = getLegacyWeeklyMockUsage(userProfile)
      if (weeklyUsage.remaining <= 0) {
        setBanner({
          tone: "error",
          text: `You've used all ${weeklyUsage.limit} free timed mocks this week. ${weeklyUsage.resetsLabel}, or upgrade to Pro for unlimited mocks.`,
        })
        return
      }
    }

    setFetching(true)
    setBanner(null)
    let pool: StoredQuestion[] = []

    try {
      for (const subject of selectedSubjects) {
        const q = query(
          collection(db, "practiceQuestions"),
          where("subject", "==", subject),
          where("exam", "==", activeExamType),
        )
        const snapshot = await getDocs(q)
        const subjectQuestions = snapshot.docs
          .map((d) => ({ id: d.id, ...d.data() } as StoredQuestion))
          .filter((q) => optionsOf(q).length >= 2 && correctLetterOf(q))

        pool.push(...shuffled(subjectQuestions).slice(0, 40))
      }

      if (pool.length === 0) {
        /* Not the student's fault, and not a configuration they got wrong — the
           library simply has nothing under those subjects yet. Say that, and
           point at the thing that does work. */
        setBanner({
          tone: "error",
          text: `No ${activeExamType} questions have been imported for ${
            selectedSubjects.length === 1 ? selectedSubjects[0] : "those subjects"
          } yet. Try other subjects, or use Curriculum practice, which covers the same syllabus.`,
        })
        setFetching(false)
        return
      }

      setQuestions(pool)
      submittedRef.current = false
      resultIdRef.current = crypto.randomUUID()
      const deadline = Date.now() + pool.length * 60 * 1000
      deadlineRef.current = deadline
      setAnswers({})
      setIndex(0)
      setTimeRemaining(pool.length * 60)
      setState("active")
      persistLegacyMock({
        questions: pool,
        answers: {},
        index: 0,
        deadline,
        examType: activeExamType,
        selectedSubjects,
        resultId: resultIdRef.current,
      })

      if (!subscription?.isPro) {
        const quotaPatch = buildLegacyWeeklyMockProfilePatch(userProfile)
        await updateDoc(doc(db, "users", uid), quotaPatch)
        setUserProfile((prev: Record<string, unknown> | null) => ({
          ...(prev ?? {}),
          ...quotaPatch,
        }))
      }
    } catch (error) {
      console.error("Failed to load questions:", error)
      setBanner({ tone: "error", text: "The exam did not load. Try again." })
    } finally {
      setFetching(false)
    }
  }

  const select = (letter: OptionLetter) => {
    const qid = questions[index]?.id
    if (!qid) return
    setAnswers((prev) => {
      const next = { ...prev, [qid]: letter }
      persistLegacyMock({ answers: next })
      return next
    })
  }

  const submit = (timeExpired = false) => {
    if (state !== "active" || submittedRef.current) return
    if (!timeExpired && timeRemaining > 0) {
      const confirmed = confirm("Submit early? You cannot undo this.")
      if (!confirmed) return
    }
    submittedRef.current = true
    clearLegacyMock()

    const totalScore = scoreAnswers(questions, answers)
    setScore(totalScore)
    setShowCalculator(false)
    setState("results")

    if (uid) {
      updateDoc(doc(db, "users", uid), {
        xp: increment(totalScore * 5),
        coins: increment(totalScore * 2),
        subjectsStudied: arrayUnion(...selectedSubjects),
      }).catch((error) => {
        console.error("Could not save mock exam rewards:", error)
        setBanner({ tone: "error", text: "Your exam rewards could not be saved. Please check your connection." })
      })
      setDoc(doc(db, "quizResults", resultIdRef.current), {
        userId: uid,
        source: "mock_exam",
        exam: examType,
        score: totalScore,
        totalQuestions: questions.length,
        createdAt: serverTimestamp(),
      }).catch((error) => {
        console.error("Could not save mock exam result:", error)
        setBanner({ tone: "error", text: "Your mock exam score could not be saved to Progress. Please check your connection." })
      })
    }
  }

  submitRef.current = submit

  /* Keep the saved cursor in step with navigation so a reload reopens the same
     question. */
  useEffect(() => {
    if (state === "active") persistLegacyMock({ index })
  }, [index, state, persistLegacyMock])

  const reset = () => {
    setShowCalculator(false)
    setNavOpen(false)
    submittedRef.current = false
    resultIdRef.current = ""
    deadlineRef.current = 0
    clearLegacyMock()
    setState("config")
    setSelectedSubjects([])
    setQuestions([])
    setAnswers({})
    setIndex(0)
    setScore(0)
    setBanner(null)
  }

  if (loading) return <LoadingState full text="Loading mock exams…" />

  if (state === "results") {
    const percent = Math.round((score / Math.max(questions.length, 1)) * 100)
    const answeredCount = questions.filter((q) => q.id && answers[q.id] !== undefined).length
    return (
      <div className="animate-fade-in">
        <PageHeader eyebrow="Mock exam" title="Results" onBack={reset} backLabel="Back to setup" />
        {banner && <p role="alert" className="mb-5 rounded-lg border border-danger/30 bg-danger/[0.06] px-4 py-3 text-body-sm text-danger">{banner.text}</p>}

        <div className="card p-6 sm:p-8 text-center">
          <span className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-streak/[0.12] text-streak">
            <Trophy size={32} aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-h2 font-semibold text-foreground">
            {score} of {questions.length} correct
          </h2>
          <p className="mt-2 text-body text-muted">
            That is {percent}%.{" "}
            <span className="font-semibold text-foreground">
              {answeredCount} of {questions.length} answered
            </span>
            {questions.length - answeredCount > 0 && (
              <span className="font-semibold text-muted"> — {questions.length - answeredCount} left blank</span>
            )}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button type="button" onClick={reset} className="btn-secondary">
              Take another mock
            </button>
            <Link href="/app" className="btn-primary">
              Back to dashboard
            </Link>
          </div>
        </div>

        <section className="mt-8">
          <h2 className="mb-4 flex items-center gap-2 text-h3 font-semibold text-foreground">
            <Award size={20} className="text-accent" aria-hidden="true" />
            Review your answers
          </h2>
          <ul className="space-y-6">
            {questions.map((q, idx) => {
              const options = optionsOf(q)
              const correct = correctLetterOf(q)
              const userAnswer = q.id ? answers[q.id] ?? null : null
              const blank = userAnswer === null
              const isCorrect = correct && userAnswer === correct
              const reviewTone = blank ? "neutral" : isCorrect ? "correct" : "wrong"
              return (
                <li
                  key={q.id}
                  className={cn(
                    "card p-4 sm:p-5",
                    reviewTone === "correct" ? "border-success/30 bg-success/[0.04]" :
                    reviewTone === "wrong" ? "border-danger/30 bg-danger/[0.04]" : "border-hairline bg-surface-sunken",
                  )}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={cn(
                        "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-caption font-semibold",
                        reviewTone === "correct" ? "bg-success/[0.12] text-success" :
                        reviewTone === "wrong" ? "bg-danger/[0.12] text-danger" : "bg-surface text-muted",
                      )}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-body font-semibold leading-relaxed text-foreground">
                        {richText(questionText(q))}
                      </h3>
                      {blank && (
                        <p className="mt-1 text-caption text-muted">Not answered — no choice was selected</p>
                      )}
                    </div>
                    {reviewTone === "correct" ? (
                      <Check size={20} className="shrink-0 text-success" aria-hidden="true" />
                    ) : reviewTone === "wrong" ? (
                      <X size={20} className="shrink-0 text-danger" aria-hidden="true" />
                    ) : (
                      <Minus size={20} className="shrink-0 text-muted" aria-hidden="true" />
                    )}
                  </div>

                  <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                    {options.map((option) => {
                      const tone = blank ? "dimmed" : optionTone(option, userAnswer, correct, true)
                      return (
                        <li key={option.letter}>
                          <div
                            className={cn(
                              "flex items-center gap-3 rounded-lg border p-3",
                              OPTION_CLASSES[tone],
                            )}
                          >
                            <span
                              className={cn(
                                "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-body-sm font-bold",
                                LETTER_CLASSES[tone],
                              )}
                            >
                              {option.letter}
                            </span>
                            <span className={cn("text-body-sm font-medium", OPTION_LABEL_CLASSES[tone])}>{richText(option.text)}</span>
                          </div>
                        </li>
                      )
                    })}
                  </ul>

                  {!blank && q.explanation && (
                    <div className="mt-4 rounded-lg border border-accent/30 bg-accent/[0.04] p-4 text-body-sm text-muted">
                      <strong className="font-semibold text-foreground">Why:</strong>{" "}
                      {richText(q.explanation)}
                    </div>
                  )}
                  {blank && (
                    <div className="mt-4 rounded-lg border border-accent/30 bg-accent/[0.04] p-4 text-body-sm text-muted">
                      <strong className="font-semibold text-foreground">Tip:</strong>{" "}
                      answer every question even if you guess — a blank is always marked wrong.
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      </div>
    )
  }

  if (state === "active") {
    const question = questions[index]
    if (!question) return null
    const options = optionsOf(question)
    const selected = question.id ? answers[question.id] ?? null : null
    const progress = Math.round(((index + 1) / questions.length) * 100)

    return (
      <div className="animate-fade-in pb-32">
        <header className="mb-6 flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              const confirmed = confirm("Exit the exam? Your progress will be lost.")
              if (confirmed) reset()
            }}
            aria-label="Exit the exam"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-hairline bg-surface text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
          >
            <X size={18} aria-hidden="true" />
          </button>

          <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-sunken">
            <div
              className="h-full rounded-full bg-accent transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>

          <button type="button" onClick={() => setShowCalculator(true)} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-hairline bg-surface text-accent" aria-label="Open practice calculator" title="Open practice calculator"><Calculator size={18} aria-hidden="true" /></button>
          <button
            type="button"
            onClick={() => setNavOpen(true)}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-hairline bg-surface text-muted transition-colors hover:bg-surface-hover hover:text-foreground lg:hidden"
            aria-label="Open question navigator"
            title="Question navigator"
          >
            <Grid size={18} aria-hidden="true" />
          </button>
          <span
            className={cn(
              "shrink-0 rounded-lg border px-3 py-1.5 text-caption font-semibold tabular-nums",
              timeRemaining < 300
                ? "border-danger/30 bg-danger/[0.06] text-danger"
                : "border-hairline bg-surface text-muted",
            )}
            role="timer"
            aria-live="off"
          >
            {formatTime(timeRemaining)}
          </span>
        </header>

        <ExamCalculator
          board={examType}
          open={showCalculator}
          onClose={() => setShowCalculator(false)}
        />
        <div className="mx-auto max-w-5xl">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-accent/30 bg-accent/[0.06] px-3 py-1.5 text-caption font-semibold text-accent">
              <BookOpen size={14} aria-hidden="true" />
              {question.subject}
            </span>
            <span className="text-body-sm font-medium text-muted">
              Question {index + 1} of {questions.length}
            </span>
          </div>

          <h1 className="mb-8 text-center text-h2 font-semibold leading-snug text-foreground">
            {richText(questionText(question))}
          </h1>

          <ul className="grid gap-3 sm:grid-cols-2">
            {options.map((option) => {
              const tone = optionTone(option, selected, null, false)
              return (
                <li key={option.letter}>
                  <button
                    type="button"
                    onClick={() => select(option.letter)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-lg border p-4 text-left transition-colors",
                      OPTION_CLASSES[tone],
                    )}
                  >
                    <span
                      className={cn(
                        "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-body-sm font-bold",
                        LETTER_CLASSES[tone],
                      )}
                    >
                      {option.letter}
                    </span>
                    <span className={cn("text-body-sm font-medium", OPTION_LABEL_CLASSES[tone])}>
                      {richText(option.text)}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>

        {/* Question navigator: static sidebar on desktop, bottom drawer on phones,
            so it never overlays the answer options on small screens. */}
        <aside className="card hidden p-4 fixed bottom-6 right-8 z-40 w-80 lg:block" aria-label="Question navigator">
          <h2 className="mb-3 text-caption font-semibold uppercase tracking-wide text-muted">
            Question navigator
          </h2>
          <div className="grid max-h-48 grid-cols-8 gap-2 overflow-y-auto">
            {questions.map((q, idx) => {
              const answered = q.id ? !!answers[q.id] : false
              const active = idx === index
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setIndex(idx)}
                  className={cn(
                    "flex h-10 items-center justify-center rounded-lg border text-caption font-semibold transition-colors",
                    active
                      ? "border-accent bg-accent text-white dark:text-ink-950"
                      : answered
                        ? "border-accent/40 bg-accent/[0.06] text-accent"
                        : "border-hairline bg-surface-sunken text-muted hover:bg-surface-hover",
                  )}
                  aria-current={active ? "step" : undefined}
                >
                  {idx + 1}
                </button>
              )
            })}
          </div>
          <button
            type="button"
            onClick={() => submit()}
            className="btn-primary mt-4 w-full"
          >
            Submit exam
          </button>
        </aside>

        {navOpen && (
          <div
            className="fixed inset-0 z-50 lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Question navigator"
          >
            <button
              type="button"
              aria-label="Close navigator"
              onClick={() => setNavOpen(false)}
              className="absolute inset-0 bg-ink-950/50 backdrop-blur-sm"
            />
            <div className="absolute inset-x-0 bottom-0 max-h-[75vh] overflow-y-auto rounded-t-2xl border-t border-hairline bg-surface p-5 shadow-2xl">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-h4 font-bold text-foreground">Question navigator</h2>
                <button
                  type="button"
                  onClick={() => setNavOpen(false)}
                  aria-label="Close navigator"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-hairline text-muted"
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
              <div className="grid grid-cols-6 gap-2">
                {questions.map((q, idx) => {
                  const answered = q.id ? !!answers[q.id] : false
                  const active = idx === index
                  return (
                    <button
                      key={q.id}
                      type="button"
                      aria-current={active ? "step" : undefined}
                      onClick={() => {
                        setIndex(idx)
                        setNavOpen(false)
                      }}
                      className={cn(
                        "flex min-h-[44px] items-center justify-center rounded-lg border text-caption font-semibold tabular-nums",
                        active
                          ? "border-accent bg-accent text-white dark:text-ink-950"
                          : answered
                            ? "border-accent/40 bg-accent/[0.06] text-accent"
                            : "border-hairline bg-surface-sunken text-muted",
                      )}
                    >
                      {idx + 1}
                    </button>
                  )
                })}
              </div>
              <button
                type="button"
                onClick={() => {
                  setNavOpen(false)
                  submit()
                }}
                className="btn-primary mt-4 w-full"
              >
                Submit exam
              </button>
            </div>
          </div>
        )}

        {/* Footer navigation */}
        <div className="fixed bottom-20 left-0 right-0 z-40 bg-gradient-to-t from-surface via-surface to-transparent p-4 sm:bottom-6 md:pl-64">
          <div className="mx-auto flex max-w-5xl items-center justify-between">
            <button
              type="button"
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              disabled={index === 0}
              className="btn-secondary"
            >
              <ChevronLeft size={16} aria-hidden="true" />
              Previous
            </button>
            <button
              type="button"
              onClick={() => setIndex((i) => Math.min(questions.length - 1, i + 1))}
              disabled={index === questions.length - 1}
              className="btn-primary"
            >
              Next
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (stagedActiveAttempt || stagedReview) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          eyebrow="Mock exams"
          title={stagedReview ? "Mock exam results" : "Timed mock sitting"}
          subtitle={
            stagedReview
              ? "Your score, subject breakdown, and worked explanations are saved to your account."
              : "Your answers and timer stay saved even if you reload this page."
          }
        />
        {banner && (
          <p
            role={banner.tone === "error" ? "alert" : "status"}
            className={cn(
              "mb-6 flex items-start gap-2.5 rounded-lg border px-4 py-3 text-body-sm",
              banner.tone === "error"
                ? "border-danger/30 bg-danger/[0.06] text-danger"
                : "border-success/30 bg-success/[0.06] text-success",
            )}
          >
            {banner.text}
          </p>
        )}
        <StagedMockRunner
          activeSitting={stagedActiveAttempt}
          review={stagedReview}
          busy={stagedBusy}
          onSaveAnswer={saveStagedAnswer}
          onSubmit={submitStagedSitting}
          onCloseReview={() => {
            setStagedReview(null)
            if (typeof window !== "undefined" && window.location.search.includes("attemptId=")) {
              window.history.replaceState({}, "", "/app/mock-exams")
            }
            void loadStagedOverview()
          }}
        />
      </div>
    )
  }

  const normalizedProfile = userProfile ? normalizeLearnerProfile(userProfile) : null
  const journeyFlags = normalizedProfile ? getLearnerJourneyFlags(normalizedProfile) : null
  const showLegacyMockSetup = !journeyFlags || journeyFlags.canAccessMockExamsRoute
  const submittedStagedHistory = stagedHistory.filter((item) => item.status === "submitted")

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Mock exams"
        title="Full timed simulations"
        subtitle={
          showLegacyMockSetup
            ? "Check which of your saved subjects are ready for timed exam practice."
            : "Mock exam access depends on your class and selected exam track."
        }
      />

      {banner && (
        <p
          role={banner.tone === "error" ? "alert" : "status"}
          className={cn(
            "mb-6 flex items-start gap-2.5 rounded-lg border px-4 py-3 text-body-sm",
            banner.tone === "error"
              ? "border-danger/30 bg-danger/[0.06] text-danger"
              : "border-success/30 bg-success/[0.06] text-success",
          )}
        >
          {banner.text}
        </p>
      )}

      {showLegacyMockSetup && !stagedAvailable && bankEmpty && (
        <LibraryPendingNotice
          className="mb-6"
          title="No papers to sit yet"
          detail="No past questions have been imported into the library yet, so there is nothing to assemble a timed paper from. AI-generated practice covers the same syllabus in the meantime."
        />
      )}

      {showLegacyMockSetup && !subscription?.isPro && (() => {
        const activeQuota = stagedQuota ?? getLegacyWeeklyMockUsage(userProfile)
        return (
          <div className="card p-4 mb-6 border-accent/30 bg-accent/[0.04]">
            <div className="flex items-start gap-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent/[0.12] text-accent">
                <Lock size={18} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-body font-semibold text-foreground">Free tier limit</h2>
                <p className="mt-1 text-body-sm text-muted">
                  Free accounts include up to {activeQuota.limit} mocks per week ({activeQuota.remaining} of{" "}
                  {activeQuota.limit} left · {activeQuota.resetsLabel}).{" "}
                  <Link href="/app/upgrade" className="font-semibold text-accent hover:underline">
                    Upgrade to Pro
                  </Link>{" "}
                  for unlimited daily mocks and advanced analytics.
                </p>
              </div>
            </div>
          </div>
        )
      })()}

      <div className={showLegacyMockSetup ? "mb-8" : ""}>
        <MockSubjectPicker
          eligibility={availability?.eligibility ?? null}
          activeBoard={availability?.activeBoard ?? null}
          onBoardChange={(board) => void checkAvailability(board)}
          match={availability?.match ?? null}
          savedSubjects={
            availability?.savedSubjects ??
            (Array.isArray(userProfile?.subjects) ? userProfile.subjects : [])
          }
          loading={availabilityLoading}
          requestError={availabilityError}
          onRetry={() => void checkAvailability(availability?.activeBoard ?? undefined)}
          weeklyAllowance={{
            remaining: stagedQuota ? stagedQuota.remaining : getLegacyWeeklyMockUsage(userProfile).remaining,
            limit: stagedQuota ? stagedQuota.limit : getLegacyWeeklyMockUsage(userProfile).limit,
            isPro: stagedQuota ? stagedQuota.isPro : Boolean(subscription?.isPro),
            isSimulated: !stagedQuota,
          }}
          primaryActionLabel={stagedAvailable ? "Choose years & start mock" : undefined}
          primaryActionBusy={stagedBusy}
          onPrimaryAction={
            stagedAvailable
              ? (evalResult) => {
                  if (evalResult.ready) setYearOverlayEval(evalResult)
                }
              : undefined
          }
        />
      </div>

      <SubjectYearOverlay
        open={Boolean(yearOverlayEval)}
        evaluation={yearOverlayEval}
        match={availability?.match ?? null}
        quotaSummary={
          subscription?.isPro || stagedQuota?.isPro
            ? "Pro · Unlimited timed mocks"
            : (() => {
                const q = stagedQuota ?? getLegacyWeeklyMockUsage(userProfile)
                return `Uses 1 of ${q.remaining} free mock${q.remaining === 1 ? "" : "s"} left this week`
              })()
        }
        busy={stagedBusy}
        onClose={() => setYearOverlayEval(null)}
        onConfirm={(subjectYears) => {
          if (yearOverlayEval) void startStagedSitting(yearOverlayEval, subjectYears)
        }}
      />

      {showLegacyMockSetup && stagedAvailable && submittedStagedHistory.length > 0 && (
        <section className="card mb-8 p-5 sm:p-6" aria-labelledby="saved-mock-results-heading">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 id="saved-mock-results-heading" className="text-h4 font-bold text-foreground">
              Saved timed mock results
            </h2>
            <Link href="/app/progress" className="link-inline text-caption">
              View Progress page
            </Link>
          </div>
          <ul className="space-y-2.5">
            {submittedStagedHistory.map((item) => (
              <li
                key={item.attemptId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-hairline bg-surface-sunken px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="text-body-sm font-semibold text-foreground">
                    {item.board} Timed Mock
                  </p>
                  <p className="text-caption text-muted nums-tabular">
                    {item.correctCount ?? 0} of {item.totalQuestions} correct ({item.percentage ?? 0}%)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadStagedOverview(item.attemptId)}
                  className="btn-secondary min-h-[44px] text-caption"
                >
                  Review answers
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {showLegacyMockSetup && !stagedAvailable && (
      <div className="card p-5 sm:p-6">
        <p className="mb-4 text-caption font-bold uppercase tracking-wide text-subtle">
          Legacy practice-bank mock setup (unchanged)
        </p>
        <div className="sm:max-w-xs">
          <label htmlFor="examType" className="field-label">
            Exam type
          </label>
          <select
            id="examType"
            value={examType}
            onChange={(e) => setExamType(e.target.value)}
            className="select-premium"
          >
            {(journeyFlags && journeyFlags.eligibleMockBoards.length > 0
              ? journeyFlags.eligibleMockBoards
              : EXAM_TYPES
            ).map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
          <p className="mt-2 text-caption text-subtle">
            Your paper is drawn from every year in the library for this board.
          </p>
        </div>

        <div className="mt-6 border-t border-hairline pt-6">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <label className="field-label">
              Select subjects <span className="text-accent">({selectedSubjects.length}/{SUBJECT_CAP})</span>
            </label>
            {selectedSubjects.length === 0 && (
              <span className="text-caption font-semibold text-danger">Pick at least one</span>
            )}
          </div>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
            {(normalizedProfile && normalizedProfile.subjects.length > 0
              ? normalizedProfile.subjects
              : SUBJECTS
            ).map((subject) => {
              const chosen = selectedSubjects.includes(subject)
              return (
                <li key={subject}>
                  <button
                    type="button"
                    onClick={() => toggleSubject(subject)}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-lg border p-3 text-left text-body-sm font-medium transition-colors",
                      chosen
                        ? "border-accent/40 bg-accent/[0.06] text-accent"
                        : "border-hairline text-muted hover:bg-surface-hover hover:text-foreground",
                    )}
                  >
                    <span className="truncate">{subject}</span>
                    {chosen && <Check size={14} className="shrink-0" aria-hidden="true" />}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>

        {selectedSubjects.length > 0 && (
          <p className="mt-6 border-t border-hairline pt-6 text-body-sm text-muted">
            <strong className="font-semibold text-foreground">Exam duration:</strong>{" "}
            {selectedSubjects.length * 40} questions, roughly {selectedSubjects.length} hour
            {selectedSubjects.length === 1 ? "" : "s"}.
          </p>
        )}

        <button
          type="button"
          onClick={() => void start()}
          disabled={selectedSubjects.length === 0 || fetching || bankEmpty === true}
          className="btn-primary mt-6 w-full sm:w-auto"
        >
          {fetching && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          <Timer size={16} aria-hidden="true" />
          {fetching ? "Preparing…" : "Start exam"}
        </button>
      </div>
      )}
    </div>
  )
}

