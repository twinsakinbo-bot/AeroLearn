"use client"

import { Check, Lock } from "lucide-react"

import {
  CLASS_LEVELS,
  DEPARTMENTS,
  type ClassLevel,
  type Department,
  type ExamType,
  type LearningMode,
} from "@/lib/constants"
import {
  getSavedSubjectLimit,
  getSelectableSubjectsForPath,
  type LearnerSetupDraft,
} from "@/lib/learner-profile"
import type { MockExamBoard } from "@/lib/mock-subject-catalog"
import { cn } from "@/lib/utils"

const JSS_LEVELS = CLASS_LEVELS.filter((level) => level.startsWith("JSS"))
const SS_LEVELS = CLASS_LEVELS.filter((level) => level.startsWith("SS"))
const PRIMARY_EXAMS: readonly ExamType[] = ["JAMB", "WAEC", "NECO", "Other"]

const MODE_OPTIONS: readonly { id: LearningMode; label: string; desc: string }[] = [
  { id: "school", label: "In school", desc: "Follow your class subjects" },
  { id: "exam", label: "Exam prep", desc: "JAMB, WAEC, or NECO only" },
  { id: "self_learning", label: "Self-paced", desc: "Learn at your own pace" },
]

function toggleBoardInList(list: readonly MockExamBoard[], board: MockExamBoard): MockExamBoard[] {
  if (list.includes(board)) {
    return list.filter((item) => item !== board)
  }
  return [...list, board]
}

export interface LearningPathFieldsProps {
  draft: LearnerSetupDraft
  onChange: (next: LearnerSetupDraft) => void
  isPro?: boolean
  onValidationNotice?: (message: string) => void
  showModePicker?: boolean
  showSchoolName?: boolean
  compact?: boolean
}

/**
 * Shared plain-English learning-path, exam-board, and subject selector used by
 * Settings and the interactive onboarding & mock-rules preview.
 *
 * - Keeps saved subjects intact when switching minor exam-board options.
 * - Auto-includes and locks English Language (Use of English) whenever JAMB is selected.
 * - Never mentions providers, preset IDs, or technical jargon.
 */
export function LearningPathFields({
  draft,
  onChange,
  isPro = false,
  onValidationNotice,
  showModePicker = true,
  showSchoolName = false,
  compact = false,
}: LearningPathFieldsProps) {
  const mode = draft.learningMode
  const isSchool = mode === "school"
  const isJSS = isSchool && Boolean(draft.classLevel?.startsWith("JSS"))
  const isJSS3 = isSchool && draft.classLevel === "JSS 3"
  const isSS = isSchool && Boolean(draft.classLevel?.startsWith("SS"))
  const isSS3 = isSchool && draft.classLevel === "SS 3"
  const isExam = mode === "exam"
  const isOtherExam = isExam && draft.examType === "Other"
  const jambSelected = isExam && !isOtherExam && draft.examBoards.includes("JAMB")

  const maxSubjects = getSavedSubjectLimit({
    learningMode: mode,
    examBoards: isExam && !isOtherExam ? draft.examBoards : isSS3 ? draft.examBoards : [],
    isPro,
  })
  const capped = Number.isFinite(maxSubjects)

  const baseSubjects = getSelectableSubjectsForPath({
    learningMode: mode,
    classLevel: draft.classLevel,
    department: draft.department,
  })

  // Keep any legacy saved subject visible (e.g. "CRS / IRK") so nothing disappears silently.
  const displayedSubjects = Array.from(new Set([...baseSubjects, ...draft.subjects]))

  const setMode = (nextMode: LearningMode) => {
    if (nextMode === mode) return
    onValidationNotice?.("")
    onChange({
      ...draft,
      learningMode: nextMode,
      classLevel: nextMode === "school" ? draft.classLevel : null,
      department: nextMode === "school" ? draft.department : null,
      examType: nextMode === "exam" ? draft.examType : null,
      examBoards: [],
      juniorExitPrep: false,
    })
  }

  const setClassLevel = (level: ClassLevel) => {
    onValidationNotice?.("")
    const movingToJSS = level.startsWith("JSS")
    onChange({
      ...draft,
      classLevel: level,
      department: movingToJSS ? null : draft.department,
      juniorExitPrep: level === "JSS 3" ? draft.juniorExitPrep : false,
      examBoards: level === "SS 3" ? draft.examBoards.filter((b): b is "WAEC" | "NECO" => b === "WAEC" || b === "NECO") : [],
    })
  }

  const setDepartment = (department: Department) => {
    onValidationNotice?.("")
    onChange({ ...draft, department })
  }

  const toggleSS3Board = (board: "WAEC" | "NECO") => {
    onValidationNotice?.("")
    const nextBoards = toggleBoardInList(draft.examBoards, board)
    onChange({ ...draft, examBoards: nextBoards })
  }

  const selectPrimaryExam = (exam: ExamType) => {
    onValidationNotice?.("")
    if (exam === "Other") {
      onChange({ ...draft, examType: "Other", examBoards: [] })
      return
    }
    const nextBoards: MockExamBoard[] = [exam]
    const nextSubjects =
      exam === "JAMB" && !draft.subjects.includes("English Language")
        ? ["English Language", ...draft.subjects].slice(0, isPro ? Infinity : 4)
        : draft.subjects
    onChange({
      ...draft,
      examType: exam,
      examBoards: nextBoards,
      subjects: nextSubjects,
    })
  }

  const toggleSecondaryExamBoard = (board: MockExamBoard) => {
    onValidationNotice?.("")
    const current = draft.examBoards.filter((item): item is MockExamBoard => item !== undefined)
    const nextBoards = toggleBoardInList(current, board)
    if (nextBoards.length === 0) return
    const nextSubjects =
      nextBoards.includes("JAMB") && !draft.subjects.includes("English Language")
        ? ["English Language", ...draft.subjects]
        : draft.subjects
    onChange({
      ...draft,
      examType: nextBoards[0],
      examBoards: nextBoards,
      subjects: nextSubjects,
    })
  }

  const toggleSubject = (subject: string) => {
    if (jambSelected && subject === "English Language") {
      onValidationNotice?.("English Language (Use of English) is required for JAMB.")
      return
    }
    if (draft.subjects.includes(subject)) {
      onValidationNotice?.("")
      onChange({
        ...draft,
        subjects: draft.subjects.filter((item) => item !== subject),
      })
      return
    }
    if (draft.subjects.length >= maxSubjects) {
      onValidationNotice?.(
        jambSelected && draft.examBoards.length === 1
          ? "JAMB takes English Language plus 3 other subjects. Remove one first to switch."
          : `You can save up to ${maxSubjects} subjects on your current setup.`,
      )
      return
    }
    onValidationNotice?.("")
    onChange({ ...draft, subjects: [...draft.subjects, subject] })
  }

  const primaryExam = draft.examType === "Other" ? "Other" : draft.examBoards[0] ?? draft.examType
  const extraBoardOptions: readonly MockExamBoard[] =
    primaryExam === "JAMB"
      ? ["WAEC", "NECO"]
      : primaryExam === "WAEC"
        ? ["JAMB", "NECO"]
        : primaryExam === "NECO"
          ? ["JAMB", "WAEC"]
          : []

  return (
    <div className={compact ? "space-y-5" : "space-y-6"}>
      {showModePicker && (
        <div>
          <p className="field-label">Learning path</p>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {MODE_OPTIONS.map((option) => {
              const active = mode === option.id
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMode(option.id)}
                  className={cn(
                    "min-h-[44px] rounded-lg border-2 p-3 text-left transition-colors",
                    active
                      ? "border-brand bg-brand/[0.06] text-foreground"
                      : "border-hairline bg-surface text-muted hover:border-brand/35 hover:text-foreground",
                  )}
                >
                  <span className={cn("block text-body-sm font-extrabold", active ? "text-brand" : "text-foreground")}>
                    {option.label}
                  </span>
                  <span className="mt-0.5 block text-caption text-muted">{option.desc}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {isSchool && (
        <div className="space-y-4 border-t border-hairline pt-4">
          {showSchoolName && (
            <div>
              <label htmlFor="lp-school-name" className="field-label">
                School name (optional)
              </label>
              <input
                id="lp-school-name"
                type="text"
                value={draft.schoolName}
                onChange={(event) => onChange({ ...draft, schoolName: event.target.value })}
                placeholder="e.g. King's College"
                className="input-premium min-h-[44px]"
              />
            </div>
          )}

          <div>
            <p className="field-label">Class level</p>
            <div className="space-y-2.5">
              <div>
                <p className="mb-1.5 text-overline uppercase text-subtle">Junior secondary</p>
                <div className="grid grid-cols-3 gap-2">
                  {JSS_LEVELS.map((level) => {
                    const active = draft.classLevel === level
                    return (
                      <button
                        key={level}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setClassLevel(level)}
                        className={cn(
                          "min-h-[44px] rounded-lg border-2 px-3 text-body-sm font-bold transition-colors",
                          active
                            ? "border-brand bg-brand-600 text-white dark:bg-brand-400 dark:text-ink-950"
                            : "border-hairline bg-surface text-muted hover:border-brand/35 hover:text-foreground",
                        )}
                      >
                        {level}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-overline uppercase text-subtle">Senior secondary</p>
                <div className="grid grid-cols-3 gap-2">
                  {SS_LEVELS.map((level) => {
                    const active = draft.classLevel === level
                    return (
                      <button
                        key={level}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setClassLevel(level)}
                        className={cn(
                          "min-h-[44px] rounded-lg border-2 px-3 text-body-sm font-bold transition-colors",
                          active
                            ? "border-brand bg-brand-600 text-white dark:bg-brand-400 dark:text-ink-950"
                            : "border-hairline bg-surface text-muted hover:border-brand/35 hover:text-foreground",
                        )}
                      >
                        {level}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          </div>

          {isJSS3 && (
            <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg border-2 border-hairline bg-surface-sunken p-3 text-body-sm text-foreground">
              <input
                type="checkbox"
                checked={draft.juniorExitPrep}
                onChange={(event) => onChange({ ...draft, juniorExitPrep: event.target.checked })}
                className="mt-1 h-4 w-4 shrink-0 accent-brand-600"
              />
              <span>
                <strong className="font-bold">Are you preparing for BECE / Junior WAEC?</strong>
                <span className="mt-0.5 block text-caption text-muted">
                  You will keep JSS 3 class lessons and practice. Senior WAEC, NECO, and JAMB mocks stay hidden.
                </span>
              </span>
            </label>
          )}

          {isSS && (
            <div>
              <p className="field-label">Department</p>
              <div className="grid grid-cols-3 gap-2">
                {DEPARTMENTS.map((dept) => {
                  const active = draft.department === dept
                  return (
                    <button
                      key={dept}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setDepartment(dept)}
                      className={cn(
                        "min-h-[44px] rounded-lg border-2 px-2.5 text-body-sm font-bold transition-colors",
                        active
                          ? "border-brand bg-brand/[0.08] text-brand"
                          : "border-hairline bg-surface text-muted hover:border-brand/35 hover:text-foreground",
                      )}
                    >
                      {dept}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {isSS3 && (
            <div>
              <p className="field-label">Exams you are sitting (optional)</p>
              <p className="mb-2.5 text-caption text-muted">
                Pick WAEC, NECO, both, or leave unchecked for class lessons only.
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                {(["WAEC", "NECO"] as const).map((board) => {
                  const active = draft.examBoards.includes(board)
                  return (
                    <button
                      key={board}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleSS3Board(board)}
                      className={cn(
                        "flex min-h-[44px] items-center justify-between gap-2 rounded-lg border-2 px-3 text-body-sm font-bold transition-colors",
                        active
                          ? "border-brand bg-brand-600 text-white dark:bg-brand-400 dark:text-ink-950"
                          : "border-hairline bg-surface text-foreground hover:border-brand/35",
                      )}
                    >
                      <span>{board}</span>
                      {active && <Check size={15} aria-hidden="true" />}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {isJSS && !isJSS3 && (
            <p className="text-caption text-muted">
              You focus on {draft.classLevel} class lessons and practice. Mock exams open in SS 3 or exam-prep mode.
            </p>
          )}
        </div>
      )}

      {isExam && (
        <div className="space-y-4 border-t border-hairline pt-4">
          <div>
            <p className="field-label">Main exam</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {PRIMARY_EXAMS.map((exam) => {
                const active = primaryExam === exam
                return (
                  <button
                    key={exam}
                    type="button"
                    aria-pressed={active}
                    onClick={() => selectPrimaryExam(exam)}
                    className={cn(
                      "min-h-[44px] rounded-lg border-2 px-3 text-body-sm font-bold transition-colors",
                      active
                        ? "border-brand bg-brand-600 text-white dark:bg-brand-400 dark:text-ink-950"
                        : "border-hairline bg-surface text-muted hover:border-brand/35 hover:text-foreground",
                    )}
                  >
                    {exam}
                  </button>
                )
              })}
            </div>
          </div>

          {!isOtherExam && extraBoardOptions.length > 0 && (
            <div>
              <p className="field-label">Also sitting another exam? (optional)</p>
              <div className="flex flex-wrap gap-2">
                {extraBoardOptions.map((board) => {
                  const active = draft.examBoards.includes(board)
                  return (
                    <button
                      key={board}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleSecondaryExamBoard(board)}
                      className={cn(
                        "flex min-h-[44px] items-center gap-2 rounded-lg border-2 px-3.5 text-body-sm font-bold transition-colors",
                        active
                          ? "border-brand bg-brand/[0.08] text-brand"
                          : "border-hairline bg-surface text-muted hover:border-brand/35 hover:text-foreground",
                      )}
                    >
                      {active && <Check size={14} aria-hidden="true" />}
                      Also sitting {board}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Subjects grid */}
      <div className="border-t border-hairline pt-4">
        <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-2">
          <p className="field-label mb-0">Saved subjects</p>
          <span className="text-caption font-bold text-muted nums-tabular">
            {capped ? `${draft.subjects.length} of ${maxSubjects} chosen` : `${draft.subjects.length} chosen`}
          </span>
        </div>

        {jambSelected && (
          <p className="mb-3 text-caption text-muted">
            English Language (Use of English) is required for JAMB and stays selected.{" "}
            {draft.examBoards.length === 1
              ? "Pick 3 more subjects."
              : "Pick at least 3 more subjects (up to 9 total)."}
          </p>
        )}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {displayedSubjects.map((subject) => {
            const selected = draft.subjects.includes(subject)
            const locked = jambSelected && subject === "English Language"
            return (
              <button
                key={subject}
                type="button"
                aria-pressed={selected}
                aria-disabled={locked || undefined}
                onClick={() => toggleSubject(subject)}
                className={cn(
                  "flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg border-2 px-3 py-2 text-left text-caption font-bold transition-colors",
                  locked
                    ? "border-brand/40 bg-brand/[0.08] text-brand"
                    : selected
                      ? "border-brand bg-brand-600 text-white dark:bg-brand-400 dark:text-ink-950"
                      : "border-hairline bg-surface text-muted hover:border-brand/35 hover:text-foreground",
                )}
              >
                <span className="min-w-0 leading-snug">
                  {subject}
                  {locked && <span className="block text-[11px] font-semibold">Required for JAMB</span>}
                </span>
                {locked ? (
                  <Lock size={14} className="shrink-0" aria-hidden="true" />
                ) : selected ? (
                  <Check size={14} className="shrink-0" aria-hidden="true" />
                ) : null}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
