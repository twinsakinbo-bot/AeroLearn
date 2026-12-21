"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import {
  AlertTriangle,
  Ban,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  HelpCircle,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { SubjectIcon } from "@/components/ui/subject-icon"
import { Tabs } from "@/components/ui/tabs"
import { BOARD_SPECS, type MockExamBoard } from "@/lib/mock-subject-catalog"
import {
  defaultSelectedForBoard,
  evaluateSittingSelection,
  type BoardAvailabilityMatch,
  type MatchedSubjectItem,
  type MockEligibility,
  type SittingEvaluation,
} from "@/lib/mock-subject-matcher"
import { cn } from "@/lib/utils"

export interface MockSubjectPickerProps {
  eligibility: MockEligibility | null
  activeBoard: MockExamBoard | null
  onBoardChange: (board: MockExamBoard) => void
  match: BoardAvailabilityMatch | null
  savedSubjects: readonly string[]
  loading: boolean
  requestError?: string | null
  onRetry: () => void
  weeklyAllowance: {
    remaining: number
    limit: number
    isPro: boolean
    isSimulated: boolean
  }
  settingsHref?: string
  onSimulatedCheckConfirm?: (evaluation: SittingEvaluation) => void
}

function StatusBadge({ status }: { status: MatchedSubjectItem["status"] }) {
  if (status === "available") {
    return (
      <Badge tone="success" className="shrink-0 whitespace-nowrap">
        <CheckCircle2 size={13} aria-hidden="true" />
        Available
      </Badge>
    )
  }
  if (status === "unavailable") {
    return (
      <Badge tone="warn" className="shrink-0 whitespace-nowrap">
        <Ban size={13} aria-hidden="true" />
        Unavailable
      </Badge>
    )
  }
  return (
    <Badge tone="danger" className="shrink-0 whitespace-nowrap">
      <HelpCircle size={13} aria-hidden="true" />
      Couldn't check
    </Badge>
  )
}

function formatCheckedTime(iso: string | null): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (!Number.isFinite(date.getTime())) return null
  return date.toLocaleTimeString("en-NG", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  })
}

export function MockSubjectPicker({
  eligibility,
  activeBoard,
  onBoardChange,
  match,
  savedSubjects,
  loading,
  requestError = null,
  onRetry,
  weeklyAllowance,
  settingsHref = "/app/settings",
  onSimulatedCheckConfirm,
}: MockSubjectPickerProps) {
  const [selected, setSelected] = useState<string[]>([])
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null)
  const [confirmedSitting, setConfirmedSitting] = useState<SittingEvaluation | null>(null)

  // Re-initialize default selections whenever the checked board or catalog snapshot changes.
  useEffect(() => {
    setSelectionNotice(null)
    setConfirmedSitting(null)
    if (!match) {
      setSelected([])
      return
    }
    setSelected(defaultSelectedForBoard(match))
  }, [match])

  const board = activeBoard ?? match?.board ?? null
  const boardSpec = board ? BOARD_SPECS[board] : null
  const sitting = match ? evaluateSittingSelection({ match, selectedSavedNames: selected }) : null
  const checkedTime = formatCheckedTime(match?.fetchedAt ?? null)

  const toggleItem = (item: MatchedSubjectItem) => {
    if (!match || !item.selectableForMock) return
    setConfirmedSitting(null)
    setSelectionNotice(null)

    if (match.board === "JAMB") {
      if (item.isCompulsory) {
        setSelectionNotice("Use of English is compulsory for JAMB (60 questions) and cannot be deselected.")
        return
      }
      setSelected((prev) => {
        if (prev.includes(item.savedName)) {
          return prev.filter((name) => name !== item.savedName)
        }
        const selectedElectives = prev.filter((name) => {
          const found = match.items.find((entry) => entry.savedName === name)
          return found && !found.isCompulsory
        })
        if (selectedElectives.length >= 3) {
          setSelectionNotice(
            "JAMB uses 3 electives plus Use of English. Deselect one elective first to switch.",
          )
          return prev
        }
        return [...prev, item.savedName]
      })
      return
    }

    if (match.board === "WAEC") {
      setSelected((prev) => (prev.includes(item.savedName) ? [] : [item.savedName]))
    }
  }

  const handleVerifySitting = () => {
    if (!sitting || !sitting.ready) return
    setConfirmedSitting(sitting)
    onSimulatedCheckConfirm?.(sitting)
  }

  const allowanceText = weeklyAllowance.isPro
    ? "Unlimited (Pro)"
    : `${weeklyAllowance.remaining} of ${weeklyAllowance.limit} left this week`

  return (
    <section
      aria-labelledby="mock-subject-picker-heading"
      className="card min-w-0 p-4 sm:p-6"
    >
      {/* Top assurance strip */}
      <div className="flex flex-col gap-4 border-b border-hairline pb-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="mock-subject-picker-heading"
              className="text-h3 font-extrabold text-foreground"
            >
              Mock subject availability
            </h2>
            <Badge tone="brand" className="whitespace-nowrap">
              Simulated ALOC check
            </Badge>
          </div>
          <p className="max-w-prose text-body-sm text-muted">
            <ShieldCheck
              size={15}
              className="mr-1.5 inline-block align-[-2px] text-success"
              aria-hidden="true"
            />
            Checking availability uses <strong className="text-foreground">0 mock attempts</strong> and never changes your saved subjects.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2.5 sm:justify-end">
          <span className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-surface-sunken px-3 text-caption font-bold text-foreground nums-tabular">
            <Clock size={14} className="shrink-0 text-brand" aria-hidden="true" />
            <span>
              {allowanceText}
              {weeklyAllowance.isSimulated && !weeklyAllowance.isPro ? " (staged rule)" : ""}
            </span>
          </span>
          <button
            type="button"
            onClick={onRetry}
            disabled={loading}
            className="btn-secondary min-h-[44px]"
          >
            {loading ? (
              <Loader2 size={15} className="animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw size={15} aria-hidden="true" />
            )}
            <span>Recheck availability</span>
          </button>
        </div>
      </div>

      {/* Request-level error (network or server error reaching our API route) */}
      {requestError && (
        <div
          role="alert"
          className="mt-5 flex flex-col gap-3 rounded-lg border-2 border-danger/35 bg-danger/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex min-w-0 items-start gap-2.5">
            <AlertTriangle size={18} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-body-sm font-bold text-danger">Couldn't load availability check</p>
              <p className="mt-0.5 text-body-sm text-foreground">
                {requestError} Your saved subjects were not changed and no mock attempt was used.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRetry}
            disabled={loading}
            className="btn-secondary min-h-[44px] shrink-0"
          >
            <RefreshCw size={15} aria-hidden="true" />
            Retry availability check
          </button>
        </div>
      )}

      {/* Initial loading state before any data arrives */}
      {!eligibility && loading && (
        <div className="flex items-center gap-3 py-10 text-body-sm text-muted" role="status">
          <Loader2 size={18} className="animate-spin text-brand" aria-hidden="true" />
          <span>Checking simulated ALOC availability for your saved subjects…</span>
        </div>
      )}

      {/* Ineligible learner view (JSS 1-2, JSS 3, SS 1-2, Other without board) */}
      {eligibility && !eligibility.eligible && (
        <div className="mt-5 space-y-5">
          <div
            role="status"
            className="flex items-start gap-3 rounded-lg bg-surface-sunken p-4 sm:p-5"
          >
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-brand">
              <Lock size={18} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 className="text-body font-extrabold text-foreground">{eligibility.title}</h3>
              <p className="mt-1 max-w-prose text-body-sm text-muted">{eligibility.detail}</p>
            </div>
          </div>

          {savedSubjects.length > 0 && (
            <div>
              <p className="mb-2.5 text-overline uppercase text-subtle">
                Your saved subjects ({savedSubjects.length} · unchanged)
              </p>
              <ul className="flex flex-wrap gap-2">
                {savedSubjects.map((subject) => (
                  <li key={subject} className="badge-neutral">
                    {subject}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap gap-3 border-t border-hairline pt-5">
            <Link href="/app/learn" className="btn-primary min-h-[44px]">
              <BookOpen size={16} aria-hidden="true" />
              Go to class lessons
            </Link>
            <Link href="/app/practice" className="btn-secondary min-h-[44px]">
              Topic practice
            </Link>
          </div>
        </div>
      )}

      {/* Eligible learner view */}
      {eligibility && eligibility.eligible && board && boardSpec && (
        <div className="mt-5 space-y-5">
          {/* Board switcher (never shows unrelated boards) */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-2">
              {eligibility.eligibleBoards.length > 1 ? (
                <Tabs
                  ariaLabel="Eligible exam boards"
                  variant="pills"
                  value={board}
                  onChange={onBoardChange}
                  options={eligibility.eligibleBoards.map((eligibleBoard) => ({
                    value: eligibleBoard,
                    label: eligibleBoard,
                  }))}
                  className="max-w-full overflow-x-auto [&_button]:min-h-[44px]"
                />
              ) : (
                <div className="inline-flex items-center gap-2">
                  <span className="text-caption font-bold uppercase tracking-wide text-subtle">
                    Exam board
                  </span>
                  <Badge tone="brand">{boardSpec.label}</Badge>
                </div>
              )}
              <p className="text-body-sm text-muted">{boardSpec.formatSummary}</p>
              {eligibility.note && (
                <p className="text-caption text-subtle">{eligibility.note}</p>
              )}
            </div>

            {match && (
              <div className="flex shrink-0 flex-wrap items-center gap-2 text-caption text-subtle nums-tabular">
                {match.presetId && <span>Preset: {match.presetId}</span>}
                {checkedTime && <span>· Checked {checkedTime}</span>}
                {match.fromCache && <Badge tone="neutral">Cached metadata</Badge>}
              </div>
            )}
          </div>

          {/* Status summary pills (icons + text + tabular counts) */}
          {match && (
            <div
              className="flex flex-wrap items-center gap-2 border-y border-hairline py-3"
              aria-label="Availability summary"
            >
              <span className="mr-1 text-caption font-bold text-foreground nums-tabular">
                {match.counts.totalSaved} saved:
              </span>
              <Badge tone="success" className="nums-tabular">
                <CheckCircle2 size={13} aria-hidden="true" />
                {match.counts.available} available
              </Badge>
              <Badge tone="warn" className="nums-tabular">
                <Ban size={13} aria-hidden="true" />
                {match.counts.unavailable} unavailable
              </Badge>
              <Badge tone={match.counts.unverified > 0 ? "danger" : "neutral"} className="nums-tabular">
                <HelpCircle size={13} aria-hidden="true" />
                {match.counts.unverified} couldn't check
              </Badge>
            </div>
          )}

          {/* Lookup failure banner */}
          {match && match.catalogState === "lookup_failed" && (
            <div
              role="alert"
              className="flex flex-col gap-3 rounded-lg border-2 border-danger/35 bg-danger/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 items-start gap-2.5">
                <AlertTriangle size={18} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-body-sm font-extrabold text-danger">
                    Availability check failed
                  </p>
                  <p className="mt-0.5 text-body-sm text-foreground">
                    {match.catalogError ?? "Couldn't reach simulated ALOC catalog metadata."}
                  </p>
                  <p className="mt-1 text-caption font-semibold text-muted">
                    Your saved subjects were not changed and no mock attempt was used.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onRetry}
                disabled={loading}
                className="btn-secondary min-h-[44px] shrink-0"
              >
                {loading ? (
                  <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw size={15} aria-hidden="true" />
                )}
                Retry availability check
              </button>
            </div>
          )}

          {/* Inline selection notice */}
          {selectionNotice && (
            <p
              role="status"
              className="rounded-lg border border-brand/25 bg-brand/[0.06] px-4 py-2.5 text-body-sm font-medium text-foreground"
            >
              {selectionNotice}
            </p>
          )}

          {/* Saved subjects grid */}
          {loading && !match ? (
            <div className="flex items-center gap-3 py-8 text-body-sm text-muted" role="status">
              <Loader2 size={18} className="animate-spin text-brand" aria-hidden="true" />
              <span>Matching saved subjects to simulated ALOC availability…</span>
            </div>
          ) : match && match.items.length === 0 ? (
            <div className="rounded-lg bg-surface-sunken p-5 text-body-sm text-muted">
              <p className="font-bold text-foreground">No saved subjects yet</p>
              <p className="mt-1">
                Add your {board} subjects in Settings to check mock availability.
              </p>
              <Link href={settingsHref} className="link-inline mt-2 inline-block">
                Update saved subjects
              </Link>
            </div>
          ) : match ? (
            <ul
              className={cn(
                "grid grid-cols-1 gap-3 md:grid-cols-2",
                loading && "opacity-70 transition-opacity",
              )}
              aria-label={`Saved subjects for ${board}`}
            >
              {match.items.map((item) => {
                const isSelected = selected.includes(item.savedName)
                const isLockedCompulsory = item.isCompulsory && item.selectableForMock
                return (
                  <li
                    key={item.savedName}
                    className={cn(
                      "flex min-w-0 flex-col justify-between rounded-xl border-2 p-4 transition-colors",
                      isSelected && item.selectableForMock
                        ? "border-brand bg-brand/[0.04]"
                        : item.status === "unverified"
                          ? "border-danger/30 bg-surface"
                          : item.status === "unavailable"
                            ? "border-hairline bg-surface-sunken/70"
                            : "border-hairline bg-surface",
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-start justify-between gap-2.5">
                        <div className="flex min-w-[11.5rem] flex-1 items-start gap-2.5">
                          <span
                            className={cn(
                              "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                              item.status === "available"
                                ? "bg-success/10 text-success"
                                : item.status === "unavailable"
                                  ? "bg-warn/10 text-warn"
                                  : "bg-danger/10 text-danger",
                            )}
                          >
                            <SubjectIcon subject={item.savedName} className="h-4 w-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <h3 className="text-body-sm font-extrabold leading-snug text-foreground">
                              {item.savedName}
                            </h3>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              {item.isCompulsory && (
                                <span className="inline-flex items-center rounded bg-brand/10 px-1.5 py-0.5 text-[11px] font-bold text-brand">
                                  Compulsory · 60 Q
                                </span>
                              )}
                              {item.alocSlug && (
                                <span className="text-[11px] font-medium text-subtle">
                                  slug: {item.alocSlug}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <StatusBadge status={item.status} />
                      </div>

                      <p className="mt-2.5 text-caption leading-relaxed text-muted">
                        {item.detail}
                      </p>
                    </div>

                    <div className="mt-3.5 border-t border-hairline pt-3">
                      {item.selectableForMock ? (
                        isLockedCompulsory ? (
                          <button
                            type="button"
                            aria-pressed="true"
                            aria-disabled="true"
                            onClick={() => toggleItem(item)}
                            className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg border-2 border-brand/30 bg-brand/10 px-3 text-caption font-extrabold text-brand"
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <Lock size={14} aria-hidden="true" />
                              Included (compulsory)
                            </span>
                            <span className="nums-tabular">{item.requiredQuestions} Q</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => toggleItem(item)}
                            className={cn(
                              "flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg border-2 px-3 text-caption font-extrabold transition-colors",
                              isSelected
                                ? "border-brand bg-brand-600 text-white dark:bg-brand-400 dark:text-ink-950"
                                : "border-hairline bg-surface text-foreground hover:border-brand/40 hover:bg-surface-hover",
                            )}
                          >
                            <span className="inline-flex items-center gap-1.5">
                              {isSelected && <Check size={14} aria-hidden="true" />}
                              {isSelected ? "Selected for mock" : "Select for mock"}
                            </span>
                            <span className="nums-tabular">
                              {item.requiredQuestions} Q
                            </span>
                          </button>
                        )
                      ) : (
                        <div className="flex min-h-[44px] flex-wrap items-center justify-between gap-2 text-caption text-muted">
                          <span className="min-w-0">
                            {item.status === "unverified"
                              ? "Retry check — kept in your saved subjects"
                              : "Not available for this mock — kept in your saved subjects"}
                          </span>
                          <Link
                            href="/app/practice"
                            className="link-inline inline-flex min-h-[44px] shrink-0 items-center text-caption"
                          >
                            Practice topic
                          </Link>
                        </div>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          ) : null}

          {/* Sitting readiness footer */}
          {match && sitting && (
            <div className="flex flex-col gap-4 border-t border-hairline pt-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-1">
                <p className="text-body-sm font-extrabold text-foreground nums-tabular">
                  {sitting.ready
                    ? sitting.board === "JAMB"
                      ? `Ready: Use of English (60) + 3 electives (40 each) = ${sitting.totalQuestions} questions · ${sitting.durationMinutes} mins`
                      : `Ready: ${sitting.sections[0]?.savedName} · ${sitting.totalQuestions} objective questions · ${sitting.durationMinutes} mins`
                    : "Not ready to verify a full sitting yet"}
                </p>
                <p className="text-caption text-muted">
                  {sitting.ready
                    ? `${match.counts.totalSaved} saved · unchanged · 0 mock attempts used · 0 provider credits spent.`
                    : `${sitting.blockingReason} ${match.counts.totalSaved} saved · unchanged · 0 mock attempts used.`}
                </p>
              </div>

              <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
                <button
                  type="button"
                  onClick={handleVerifySitting}
                  disabled={!sitting.ready || loading}
                  className="btn-primary min-h-[44px] w-full sm:w-auto"
                >
                  <ShieldCheck size={16} aria-hidden="true" />
                  Verify mock sitting (simulated)
                </button>
              </div>
            </div>
          )}

          {/* Dry-run verification result */}
          {confirmedSitting && confirmedSitting.ready && (
            <div
              role="status"
              className="rounded-lg border-2 border-success/35 bg-success/[0.06] p-4"
            >
              <div className="flex items-start gap-2.5">
                <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
                <div className="min-w-0 space-y-2">
                  <p className="text-body-sm font-extrabold text-foreground">
                    Dry-run check passed — live ALOC session launch is not enabled yet
                  </p>
                  <p className="text-body-sm text-muted nums-tabular">
                    Preset <strong className="text-foreground">{confirmedSitting.presetId}</strong> ·{" "}
                    {confirmedSitting.totalQuestions} questions · {confirmedSitting.durationMinutes} mins ·{" "}
                    <strong className="text-foreground">0 provider credits spent</strong> ·{" "}
                    <strong className="text-foreground">0 mock attempts consumed</strong> ·{" "}
                    Saved choices mutated: <strong className="text-foreground">No</strong>.
                  </p>
                  <ul className="flex flex-wrap gap-2">
                    {confirmedSitting.sections.map((section) => (
                      <li key={section.alocSlug} className="badge-success nums-tabular">
                        {section.savedName} ({section.count} Q)
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
