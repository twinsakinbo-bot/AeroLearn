"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { BookOpen, CheckCircle2, EyeOff, FlaskConical, History, Save } from "lucide-react"

import { MockSubjectPicker } from "@/components/mock-exams/MockSubjectPicker"
import { LearningPathFields } from "@/components/onboarding/LearningPathFields"
import { Badge } from "@/components/ui/badge"
import { Logo } from "@/components/ui/logo"
import { getNavGroupsForLearner } from "@/components/ui/nav-config"
import { ThemeToggle } from "@/components/ui/theme-toggle"
import {
  buildLearnerProfilePatch,
  getLearnerJourneyFlags,
  normalizeLearnerProfile,
  validateLearnerSetup,
  type LearnerSetupDraft,
} from "@/lib/learner-profile"
import type { MockExamBoard } from "@/lib/mock-subject-catalog"
import type { BoardAvailabilityMatch, MockEligibility } from "@/lib/mock-subject-matcher"
import { cn } from "@/lib/utils"

const PREVIEW_STORAGE_KEY = "aerolearn-journey-preview-v1"

interface SampleJourney {
  readonly id: string
  readonly label: string
  readonly rawProfile: Record<string, unknown>
}

const SAMPLE_JOURNEYS: readonly SampleJourney[] = [
  {
    id: "jss2",
    label: "JSS 2",
    rawProfile: {
      learningMode: "school",
      classLevel: "JSS 2",
      subjects: ["English Language", "Mathematics", "Basic Science", "Social Studies"],
      onboardingCompleted: true,
    },
  },
  {
    id: "jss3-bece",
    label: "JSS 3 (BECE)",
    rawProfile: {
      learningMode: "school",
      classLevel: "JSS 3",
      juniorExitPrep: true,
      subjects: ["English Language", "Mathematics", "Basic Science", "Basic Technology", "Social Studies"],
      onboardingCompleted: true,
    },
  },
  {
    id: "ss3-waec-only",
    label: "SS 3 (WAEC only)",
    rawProfile: {
      learningMode: "school",
      classLevel: "SS 3",
      department: "Science",
      examBoards: ["WAEC"],
      subjects: ["English Language", "Mathematics", "Biology", "Physics", "Chemistry"],
      onboardingCompleted: true,
    },
  },
  {
    id: "ss3-dual",
    label: "SS 3 (WAEC & NECO)",
    rawProfile: {
      learningMode: "school",
      classLevel: "SS 3",
      department: "Science",
      examBoards: ["WAEC", "NECO"],
      subjects: ["English Language", "Mathematics", "Biology", "Civic Education", "Agricultural Science"],
      onboardingCompleted: true,
    },
  },
  {
    id: "jamb-only",
    label: "JAMB only",
    rawProfile: {
      learningMode: "exam",
      examType: "JAMB",
      examBoards: ["JAMB"],
      subjects: ["English Language", "Mathematics", "Physics", "Chemistry"],
      onboardingCompleted: true,
    },
  },
  {
    id: "jamb-waec",
    label: "JAMB + WAEC",
    rawProfile: {
      learningMode: "exam",
      examType: "JAMB",
      examBoards: ["JAMB", "WAEC"],
      subjects: ["English Language", "Mathematics", "Physics", "Chemistry", "Biology"],
      onboardingCompleted: true,
    },
  },
  {
    id: "waec-only",
    label: "WAEC only",
    rawProfile: {
      learningMode: "exam",
      examType: "WAEC",
      examBoards: ["WAEC"],
      subjects: ["English Language", "Mathematics", "Biology", "Civic Education"],
      onboardingCompleted: true,
    },
  },
  {
    id: "neco-only",
    label: "NECO only",
    rawProfile: {
      learningMode: "exam",
      examType: "NECO",
      examBoards: ["NECO"],
      subjects: ["Civic Education", "Commerce", "Government", "English Language"],
      onboardingCompleted: true,
    },
  },
  {
    id: "legacy-user",
    label: "Existing user (legacy)",
    rawProfile: {
      learningMode: "exam",
      examType: "JAMB",
      // No examBoards field — legacy shape from main, plus combined "CRS / IRK"
      subjects: ["English Language", "Economics", "Commerce", "CRS / IRK"],
      onboardingCompleted: true,
    },
  },
]

function toDraft(raw: Record<string, unknown>): LearnerSetupDraft {
  const normalized = normalizeLearnerProfile(raw)
  return {
    learningMode: normalized.learningMode,
    classLevel: normalized.classLevel,
    department: normalized.department,
    schoolName: normalized.schoolName,
    examType: normalized.examType,
    examBoards: [...normalized.examBoards],
    juniorExitPrep: normalized.juniorExitPrep,
    subjects: [...normalized.subjects],
    studyEmailsEnabled: true,
  }
}

interface PreviewResponse {
  eligibility: MockEligibility
  activeBoard: MockExamBoard | null
  match: BoardAvailabilityMatch | null
  savedSubjects: readonly string[]
}

export function OnboardingMocksPreviewHarness() {
  const [selectedSampleId, setSelectedSampleId] = useState<string>("jamb-waec")
  const [savedProfile, setSavedProfile] = useState<Record<string, unknown>>(SAMPLE_JOURNEYS[5].rawProfile)
  const [draft, setDraft] = useState<LearnerSetupDraft>(() => toDraft(SAMPLE_JOURNEYS[5].rawProfile))
  const [hydrated, setHydrated] = useState(false)

  const [banner, setBanner] = useState<{ tone: "success" | "error"; text: string } | null>(null)
  const [availability, setAvailability] = useState<PreviewResponse | null>(null)
  const [loadingCheck, setLoadingCheck] = useState(false)
  const [requestError, setRequestError] = useState<string | null>(null)
  const requestIdRef = useRef(0)

  // Restore saved preview state after reload so reviewers can verify reload persistence.
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(PREVIEW_STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as { sampleId?: string; savedProfile?: Record<string, unknown> }
        if (parsed.savedProfile && typeof parsed.savedProfile === "object") {
          setSelectedSampleId(typeof parsed.sampleId === "string" ? parsed.sampleId : "custom")
          setSavedProfile(parsed.savedProfile)
          setDraft(toDraft(parsed.savedProfile))
        }
      }
    } catch {
      // Ignore malformed preview storage.
    } finally {
      setHydrated(true)
    }
  }, [])

  const runAvailabilityCheck = useCallback(
    async (profileToCheck: Record<string, unknown>, board?: MockExamBoard) => {
      const reqId = ++requestIdRef.current
      setLoadingCheck(true)
      setRequestError(null)
      try {
        const response = await fetch("/api/preview/mock-subject-picker", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({
            customProfile: profileToCheck,
            scenario: "default",
            ...(board ? { board } : {}),
          }),
        })
        const json = (await response.json().catch(() => null)) as (PreviewResponse & { error?: string }) | null
        if (reqId !== requestIdRef.current) return
        if (!response.ok || !json?.eligibility) {
          setRequestError(json?.error || "Could not check subject availability right now.")
          return
        }
        setAvailability(json)
      } catch {
        if (reqId !== requestIdRef.current) return
        setRequestError("Network error checking subject availability.")
      } finally {
        if (reqId === requestIdRef.current) setLoadingCheck(false)
      }
    },
    [],
  )

  useEffect(() => {
    if (!hydrated) return
    void runAvailabilityCheck(savedProfile)
  }, [hydrated, savedProfile, runAvailabilityCheck])

  const loadSample = (sample: SampleJourney) => {
    setSelectedSampleId(sample.id)
    setSavedProfile(sample.rawProfile)
    setDraft(toDraft(sample.rawProfile))
    setBanner({ tone: "success", text: `Loaded "${sample.label}".` })
    try {
      sessionStorage.setItem(
        PREVIEW_STORAGE_KEY,
        JSON.stringify({ sampleId: sample.id, savedProfile: sample.rawProfile }),
      )
    } catch {
      // Ignore storage error.
    }
  }

  const handleSave = () => {
    const check = validateLearnerSetup(draft)
    if (!check.ok) {
      setBanner({ tone: "error", text: check.message })
      return
    }
    const patch = {
      ...buildLearnerProfilePatch(draft),
      onboardingCompleted: true,
    }
    setSavedProfile(patch)
    setSelectedSampleId("custom")
    setBanner({
      tone: "success",
      text: "Changes saved for this preview. Study history stayed untouched and menu/mock rules updated below.",
    })
    try {
      sessionStorage.setItem(
        PREVIEW_STORAGE_KEY,
        JSON.stringify({ sampleId: "custom", savedProfile: patch }),
      )
    } catch {
      // Ignore storage error.
    }
  }

  const normalized = normalizeLearnerProfile(savedProfile)
  const journey = getLearnerJourneyFlags(normalized)
  const visibleGroups = getNavGroupsForLearner({ showMockExamsNav: journey.showMockExamsNav })
  const visibleNavLabels = visibleGroups.flatMap((group) => group.items.map((item) => item.label))

  const dashboardSummary = journey.isExamOnlyTrack
    ? `${journey.eligibleMockBoards.join(" & ")} exam prep only — no school class feed`
    : journey.isJss3JuniorTrack
      ? normalized.juniorExitPrep
        ? "JSS 3 class lessons + BECE prep note (senior mocks hidden)"
        : "JSS 3 class lessons only (senior mocks hidden)"
      : normalized.learningMode === "school"
        ? normalized.classLevel === "SS 3"
          ? journey.eligibleMockBoards.length > 0
            ? `SS 3 class lessons + ${journey.eligibleMockBoards.join(" & ")} mocks`
            : "SS 3 class lessons only (no exams chosen yet)"
          : `${normalized.classLevel || "School"} class lessons only (mocks hidden)`
        : "Self-paced learning (no exam board chosen)"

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
            <Link
              href="/preview/mock-subject-picker"
              className="btn-secondary hidden min-h-[44px] sm:inline-flex"
            >
              Subject picker
            </Link>
            <Link
              href="/preview/timed-mock"
              className="btn-secondary hidden min-h-[44px] md:inline-flex"
            >
              Timed mock
            </Link>
            <ThemeToggle className="h-11 w-11 shrink-0" />
          </div>
        </div>
      </header>

      <main id="main" className="container-page space-y-6 py-6 sm:py-8">
        <div>
          <p className="eyebrow mb-2">Preview only · Live site unchanged</p>
          <h1 className="text-h1 text-foreground">Setup & mock rules</h1>
          <p className="mt-2 max-w-prose text-body text-muted">
            Switch between sample students or edit subjects yourself to see what menu items, dashboard view, and mock options each student gets.
          </p>
        </div>

        {/* Quick sample journeys */}
        <section aria-labelledby="sample-journeys-heading" className="card p-4 sm:p-5">
          <h2 id="sample-journeys-heading" className="text-body-sm font-extrabold text-foreground">
            Try a sample student
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {SAMPLE_JOURNEYS.map((sample) => {
              const active = selectedSampleId === sample.id
              return (
                <button
                  key={sample.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => loadSample(sample)}
                  className={cn(
                    "min-h-[44px] rounded-lg border-2 px-3 text-caption font-bold transition-colors",
                    active
                      ? "border-brand bg-brand-600 text-white dark:bg-brand-400 dark:text-ink-950"
                      : "border-hairline bg-surface text-foreground hover:border-brand/35",
                  )}
                >
                  {sample.label}
                </button>
              )
            })}
          </div>
        </section>

        {/* Interactive setup editor */}
        <section aria-labelledby="edit-setup-heading" className="card space-y-5 p-4 sm:p-6">
          <div className="flex flex-col gap-3 border-b border-hairline pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 id="edit-setup-heading" className="text-h3 font-extrabold text-foreground">
                Edit student setup
              </h2>
              <p className="mt-1 text-caption text-muted">
                Saved choices persist when you reload this page.
              </p>
            </div>
            <span className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-surface-sunken px-3 text-caption font-bold text-foreground nums-tabular">
              <History size={15} className="shrink-0 text-success" aria-hidden="true" />
              Study history: 3 lessons done · 120 XP (unchanged)
            </span>
          </div>

          {banner && (
            <p
              role={banner.tone === "error" ? "alert" : "status"}
              className={cn(
                "rounded-lg border px-4 py-3 text-body-sm font-medium",
                banner.tone === "error"
                  ? "border-danger/30 bg-danger/[0.06] text-danger"
                  : "border-success/30 bg-success/[0.06] text-success",
              )}
            >
              {banner.text}
            </p>
          )}

          <LearningPathFields
            draft={draft}
            onChange={(next) => {
              setDraft(next)
              if (banner?.tone === "success") setBanner(null)
            }}
            onValidationNotice={(message) => {
              if (message) setBanner({ tone: "error", text: message })
              else if (banner?.tone === "error") setBanner(null)
            }}
          />

          <div className="border-t border-hairline pt-4">
            <button type="button" onClick={handleSave} className="btn-primary min-h-[44px] w-full sm:w-auto">
              <Save size={16} aria-hidden="true" />
              Save changes
            </button>
          </div>
        </section>

        {/* Live Student Menu & Dashboard Summary */}
        <section aria-labelledby="student-sees-heading" className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="card p-4 sm:p-5">
            <h2 id="student-sees-heading" className="flex items-center gap-2 text-body font-extrabold text-foreground">
              {journey.showMockExamsNav ? (
                <CheckCircle2 size={18} className="text-success" aria-hidden="true" />
              ) : (
                <EyeOff size={18} className="text-muted" aria-hidden="true" />
              )}
              Menu: Mock Exams is {journey.showMockExamsNav ? "shown" : "hidden"}
            </h2>
            <p className="mt-2 text-caption text-muted">
              Navigation links this student actually sees:
            </p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {visibleNavLabels.map((label) => (
                <li
                  key={label}
                  className={cn(
                    label === "Mock Exams" ? "badge-success" : "badge-neutral",
                  )}
                >
                  {label}
                </li>
              ))}
            </ul>
          </div>

          <div className="card p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-body font-extrabold text-foreground">
              <BookOpen size={18} className="text-brand" aria-hidden="true" />
              Dashboard view
            </h2>
            <p className="mt-2 text-body-sm font-semibold text-foreground">{dashboardSummary}</p>
            <p className="mt-2 text-caption text-muted">
              Eligible mock boards:{" "}
              <strong className="text-foreground">
                {journey.eligibleMockBoards.length > 0 ? journey.eligibleMockBoards.join(", ") : "None"}
              </strong>
            </p>
          </div>
        </section>

        {/* Live Mock Subject Picker using saved profile */}
        <MockSubjectPicker
          eligibility={availability?.eligibility ?? null}
          activeBoard={availability?.activeBoard ?? null}
          onBoardChange={(board) => void runAvailabilityCheck(savedProfile, board)}
          match={availability?.match ?? null}
          savedSubjects={availability?.savedSubjects ?? normalized.subjects}
          loading={loadingCheck}
          requestError={requestError}
          onRetry={() => void runAvailabilityCheck(savedProfile, availability?.activeBoard ?? undefined)}
          weeklyAllowance={{
            remaining: 2,
            limit: 2,
            isPro: false,
            isSimulated: true,
          }}
        />
      </main>
    </div>
  )
}
