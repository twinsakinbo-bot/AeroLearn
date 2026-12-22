"use client"

import { useEffect, useMemo, useState } from "react"
import { Calendar, Clock, Loader2, ShieldCheck, X } from "lucide-react"

import type { BoardAvailabilityMatch, SittingEvaluation } from "@/lib/mock-subject-matcher"
import { cn } from "@/lib/utils"

export type SubjectYearChoice = number | "mixed"

export interface SubjectYearOverlayProps {
  open: boolean
  evaluation: Extract<SittingEvaluation, { ready: true }> | null
  match: BoardAvailabilityMatch | null
  quotaSummary: string
  busy: boolean
  onClose: () => void
  onConfirm: (subjectYears: Record<string, SubjectYearChoice>) => void
}

const FALLBACK_YEARS = [2024, 2023, 2022, 2021, 2020, 2019] as const

export function SubjectYearOverlay({
  open,
  evaluation,
  match,
  quotaSummary,
  busy,
  onClose,
  onConfirm,
}: SubjectYearOverlayProps) {
  const sectionsWithYears = useMemo(() => {
    if (!evaluation) return []
    return evaluation.sections.map((section) => {
      const matched = match?.items.find(
        (item) => item.alocSlug === section.alocSlug || item.savedName === section.savedName,
      )
      const rawYears =
        matched && matched.yearsAvailable.length > 0 ? matched.yearsAvailable : FALLBACK_YEARS
      const years = [...new Set(rawYears)].sort((a, b) => b - a)
      return {
        ...section,
        years,
      }
    })
  }, [evaluation, match])

  const quickYears = useMemo(() => {
    const allYears = new Set<number>()
    for (const sec of sectionsWithYears) {
      for (const yr of sec.years) allYears.add(yr)
    }
    return [...allYears].sort((a, b) => b - a).slice(0, 5)
  }, [sectionsWithYears])

  const [choices, setChoices] = useState<Record<string, SubjectYearChoice>>({})

  useEffect(() => {
    if (!open || !evaluation) return
    const next: Record<string, SubjectYearChoice> = {}
    for (const sec of evaluation.sections) {
      next[sec.alocSlug] = "mixed"
    }
    setChoices(next)
  }, [open, evaluation])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onClose()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [open, busy, onClose])

  if (!open || !evaluation) return null

  const applyAll = (value: SubjectYearChoice) => {
    const next: Record<string, SubjectYearChoice> = {}
    for (const sec of sectionsWithYears) {
      if (value === "mixed") {
        next[sec.alocSlug] = "mixed"
      } else {
        next[sec.alocSlug] = sec.years.includes(value) ? value : "mixed"
      }
    }
    setChoices(next)
  }

  const allEqual = (target: SubjectYearChoice) =>
    sectionsWithYears.length > 0 &&
    sectionsWithYears.every((sec) => (choices[sec.alocSlug] ?? "mixed") === target)

  const durationLabel =
    evaluation.durationMinutes >= 60
      ? `${Math.floor(evaluation.durationMinutes / 60)} hr${Math.floor(evaluation.durationMinutes / 60) === 1 ? "" : "s"}${evaluation.durationMinutes % 60 ? ` ${evaluation.durationMinutes % 60} mins` : ""}`
      : `${evaluation.durationMinutes} mins`

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="subject-year-overlay-title"
        className="flex max-h-[90vh] w-full flex-col overflow-hidden rounded-t-3xl border border-hairline bg-surface shadow-2xl sm:max-w-lg sm:rounded-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-hairline px-5 py-4">
          <div className="min-w-0">
            <p className="text-caption font-bold uppercase tracking-wide text-brand">
              {evaluation.board} Mock Setup
            </p>
            <h2
              id="subject-year-overlay-title"
              className="mt-0.5 text-h4 font-extrabold text-foreground"
            >
              Choose question year per subject
            </h2>
            <p className="mt-1 text-caption text-muted">
              Pick a specific year for each subject, or keep{" "}
              <strong className="text-foreground">Mixed</strong> for questions across available years.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close year picker"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-hairline bg-surface-sunken text-muted hover:text-foreground"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* Quick-set bar */}
        <div className="space-y-2 border-b border-hairline bg-surface-sunken px-5 py-3">
          <p className="flex items-center gap-1.5 text-caption font-semibold text-muted">
            <Calendar size={14} className="text-brand" aria-hidden="true" />
            Quick set all subjects to:
          </p>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => applyAll("mixed")}
              className={cn(
                "min-h-[36px] rounded-full border px-3 text-caption font-bold transition-colors",
                allEqual("mixed")
                  ? "border-brand bg-brand text-white"
                  : "border-hairline bg-surface text-foreground hover:bg-surface-hover",
              )}
            >
              Mixed (Recommended)
            </button>
            {quickYears.map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => applyAll(yr)}
                className={cn(
                  "min-h-[36px] rounded-full border px-3 text-caption font-bold nums-tabular transition-colors",
                  allEqual(yr)
                    ? "border-brand bg-brand text-white"
                    : "border-hairline bg-surface text-foreground hover:bg-surface-hover",
                )}
              >
                {yr}
              </button>
            ))}
          </div>
        </div>

        {/* Per-subject selectors */}
        <div className="flex-1 space-y-2.5 overflow-y-auto px-5 py-4">
          {sectionsWithYears.map((sec) => {
            const currentValue = choices[sec.alocSlug] ?? "mixed"
            return (
              <div
                key={sec.alocSlug}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-surface-sunken px-3.5 py-3"
              >
                <div className="min-w-0">
                  <p className="text-body-sm font-bold text-foreground">{sec.savedName}</p>
                  <p className="text-caption text-muted nums-tabular">
                    {sec.count} questions · {sec.years.length} years available
                  </p>
                </div>
                <select
                  aria-label={`Question year for ${sec.savedName}`}
                  value={String(currentValue)}
                  disabled={busy}
                  onChange={(event) => {
                    const raw = event.target.value
                    setChoices((prev) => ({
                      ...prev,
                      [sec.alocSlug]: raw === "mixed" ? "mixed" : Number(raw),
                    }))
                  }}
                  className="select-premium min-h-[44px] w-full text-caption font-semibold sm:w-auto sm:min-w-[168px]"
                >
                  <option value="mixed">Mixed (All years)</option>
                  {sec.years.map((yr) => (
                    <option key={yr} value={String(yr)}>
                      {yr} Past Questions
                    </option>
                  ))}
                </select>
              </div>
            )
          })}
        </div>

        {/* Footer */}
        <div className="space-y-3 border-t border-hairline bg-surface-sunken px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-caption">
            <span className="inline-flex items-center gap-1.5 font-bold text-foreground nums-tabular">
              <Clock size={14} className="text-brand" aria-hidden="true" />
              {evaluation.totalQuestions} questions · {durationLabel}
            </span>
            <span className="text-muted">{quotaSummary}</span>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="btn-secondary min-h-[44px] w-full sm:w-auto"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onConfirm(choices)}
              disabled={busy}
              className="btn-primary min-h-[44px] w-full sm:w-auto"
            >
              {busy ? (
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
              ) : (
                <ShieldCheck size={16} aria-hidden="true" />
              )}
              {busy ? "Starting timed mock…" : `Start ${evaluation.board} Timed Mock`}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
