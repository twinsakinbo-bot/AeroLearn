"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { FlaskConical, ShieldCheck } from "lucide-react"

import { MockSubjectPicker } from "@/components/mock-exams/MockSubjectPicker"
import { Badge } from "@/components/ui/badge"
import { Logo } from "@/components/ui/logo"
import { ThemeToggle } from "@/components/ui/theme-toggle"
import type { AlocCatalogScenario } from "@/lib/aloc-catalog-adapter"
import type { MockExamBoard } from "@/lib/mock-subject-catalog"
import {
  PREVIEW_PERSONAS,
  type BoardAvailabilityMatch,
  type MockEligibility,
} from "@/lib/mock-subject-matcher"

interface PreviewApiResponse {
  persona: { id: string; label: string; summary: string }
  scenario: AlocCatalogScenario
  eligibility: MockEligibility
  activeBoard: MockExamBoard | null
  match: BoardAvailabilityMatch | null
  savedSubjects: readonly string[]
  mockAttemptsConsumed: 0
  providerCreditsUsed: 0
  savedChoicesMutated: false
}

const SCENARIO_OPTIONS: readonly { value: AlocCatalogScenario; label: string }[] = [
  { value: "default", label: "Normal mix" },
  { value: "all_verified", label: "All main subjects ready" },
  { value: "lookup_timeout", label: "Check timed out" },
  { value: "lookup_server_error", label: "Service not responding" },
  { value: "lookup_rate_limited", label: "Too many checks" },
]

function isFailureScenario(scenario: AlocCatalogScenario): boolean {
  return (
    scenario === "lookup_timeout" ||
    scenario === "lookup_server_error" ||
    scenario === "lookup_rate_limited"
  )
}

export function MockSubjectPickerPreviewHarness() {
  const [personaId, setPersonaId] = useState<string>(PREVIEW_PERSONAS[0].id)
  const [scenario, setScenario] = useState<AlocCatalogScenario>("default")
  const [retryRecovers, setRetryRecovers] = useState(true)

  const [data, setData] = useState<PreviewApiResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [requestError, setRequestError] = useState<string | null>(null)
  const [checksRun, setChecksRun] = useState(0)
  const [totalAttemptsConsumed, setTotalAttemptsConsumed] = useState(0)
  const [anyMutated, setAnyMutated] = useState(false)
  const requestIdRef = useRef(0)

  const runLookup = useCallback(
    async (params: {
      nextPersonaId: string
      nextScenario: AlocCatalogScenario
      nextBoard?: MockExamBoard
      bypassCache?: boolean
    }) => {
      const requestId = ++requestIdRef.current
      setLoading(true)
      setRequestError(null)
      try {
        const response = await fetch("/api/preview/mock-subject-picker", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({
            personaId: params.nextPersonaId,
            scenario: params.nextScenario,
            ...(params.nextBoard ? { board: params.nextBoard } : {}),
            ...(params.bypassCache ? { bypassCache: true } : {}),
          }),
        })
        const json = (await response.json().catch(() => null)) as
          | (PreviewApiResponse & { error?: string })
          | null
        if (requestId !== requestIdRef.current) return
        if (!response.ok || !json || !json.eligibility) {
          setRequestError(json?.error || "Preview API returned an unexpected error.")
          return
        }
        setData(json)
        setChecksRun((count) => count + 1)
        setTotalAttemptsConsumed((sum) => sum + (json.mockAttemptsConsumed ?? 0))
        if (json.savedChoicesMutated) setAnyMutated(true)
      } catch {
        if (requestId !== requestIdRef.current) return
        setRequestError("Network error calling the simulated preview endpoint.")
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false)
        }
      }
    },
    [],
  )

  useEffect(() => {
    void runLookup({ nextPersonaId: personaId, nextScenario: scenario })
  }, [personaId, scenario, runLookup])

  const handlePersonaChange = (nextPersonaId: string) => {
    setPersonaId(nextPersonaId)
  }

  const handleScenarioChange = (nextScenario: AlocCatalogScenario) => {
    setScenario(nextScenario)
  }

  const handleBoardChange = (nextBoard: MockExamBoard) => {
    void runLookup({ nextPersonaId: personaId, nextScenario: scenario, nextBoard })
  }

  const handleRetry = () => {
    const targetScenario: AlocCatalogScenario =
      isFailureScenario(scenario) && retryRecovers ? "default" : scenario
    if (targetScenario !== scenario) {
      setScenario(targetScenario)
      return
    }
    void runLookup({
      nextPersonaId: personaId,
      nextScenario: targetScenario,
      nextBoard: data?.activeBoard ?? undefined,
      bypassCache: true,
    })
  }

  const activePersona = PREVIEW_PERSONAS.find((item) => item.id === personaId) ?? PREVIEW_PERSONAS[0]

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
              href="/preview/onboarding-and-mocks"
              className="btn-secondary hidden min-h-[44px] sm:inline-flex"
            >
              Test setup &amp; rules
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
          <h1 className="text-h1 text-foreground">Mock subject picker</h1>
          <p className="mt-2 max-w-prose text-body text-muted">
            See which of a student's saved subjects are ready for mock exams. This preview uses sample students and never changes real accounts or mock attempts.
          </p>
        </div>

        {/* Preview Controls */}
        <section
          aria-labelledby="preview-controls-heading"
          className="card bg-surface p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
            <h2 id="preview-controls-heading" className="text-body-sm font-extrabold text-foreground">
              Test different students
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="min-w-0">
              <label htmlFor="preview-persona" className="field-label">
                Sample student
              </label>
              <select
                id="preview-persona"
                value={personaId}
                onChange={(event) => handlePersonaChange(event.target.value)}
                className="select-premium min-h-[44px]"
              >
                {PREVIEW_PERSONAS.map((persona) => (
                  <option key={persona.id} value={persona.id}>
                    {persona.label}
                  </option>
                ))}
              </select>
              <p className="field-hint">{activePersona.summary}</p>
            </div>

            <div className="min-w-0">
              <label htmlFor="preview-scenario" className="field-label">
                Availability check
              </label>
              <select
                id="preview-scenario"
                value={scenario}
                onChange={(event) => handleScenarioChange(event.target.value as AlocCatalogScenario)}
                className="select-premium min-h-[44px]"
              >
                {SCENARIO_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <label className="mt-2.5 flex min-h-[44px] cursor-pointer items-center gap-2.5 text-caption font-semibold text-muted">
                <input
                  type="checkbox"
                  checked={retryRecovers}
                  onChange={(event) => setRetryRecovers(event.target.checked)}
                  className="h-4 w-4 rounded border-hairline accent-brand-600"
                />
                <span>Retry works on next try</span>
              </label>
            </div>
          </div>

          {/* Live status bar */}
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-hairline pt-3 text-caption font-bold text-muted nums-tabular">
            <span className="inline-flex items-center gap-1.5 text-success">
              <ShieldCheck size={14} aria-hidden="true" />
              Saved subjects changed: {anyMutated ? "Yes" : "No"}
            </span>
            <span>Mock attempts used: {totalAttemptsConsumed}</span>
            <span>Checks run: {checksRun}</span>
          </div>
        </section>

        {/* Picker */}
        <MockSubjectPicker
          eligibility={data?.eligibility ?? null}
          activeBoard={data?.activeBoard ?? null}
          onBoardChange={handleBoardChange}
          match={data?.match ?? null}
          savedSubjects={data?.savedSubjects ?? activePersona.profile.subjects}
          loading={loading}
          requestError={requestError}
          onRetry={handleRetry}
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
