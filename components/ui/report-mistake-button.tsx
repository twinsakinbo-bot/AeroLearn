"use client"

import { useState } from "react"
import { auth } from "@/lib/auth"
import { db, doc, serverTimestamp, setDoc } from "@/lib/db"
import { CheckCircle2, Flag, Loader2, X } from "lucide-react"

const REASONS = [
  "Wrong answer key",
  "Unclear or wrong explanation",
  "Off-syllabus or wrong class level",
  "Typo or formatting error",
] as const

export interface ReportMistakeButtonProps {
  readonly contentType: "lesson" | "practice_question" | "mock_question"
  readonly contentId: string
  readonly subject?: string | null
  readonly classLevel?: string | null
  readonly contextLabel?: string
  readonly compact?: boolean
}

/**
 * Lets any signed-in student flag an AI-generated/AI-reviewed lesson, practice
 * question, or mock review item directly into `public.reports` (RLS allows
 * `data->>'reportedBy' = public.me()`), so teachers only spot-check flagged items.
 */
export function ReportMistakeButton({
  contentType,
  contentId,
  subject,
  classLevel,
  contextLabel,
  compact = false,
}: ReportMistakeButtonProps) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState<string>(REASONS[0])
  const [detail, setDetail] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState("")

  if (submitted) {
    return (
      <span
        role="status"
        className="inline-flex items-center gap-1.5 text-caption font-semibold text-success"
      >
        <CheckCircle2 size={14} aria-hidden="true" />
        Reported — thanks for helping us improve
      </span>
    )
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const user = auth.currentUser
    if (!user) {
      setError("Sign in to submit a report.")
      return
    }
    setSubmitting(true)
    setError("")
    try {
      await setDoc(doc(db, "reports", crypto.randomUUID()), {
        reportedBy: user.uid,
        contentType,
        contentId,
        subject: subject ?? null,
        classLevel: classLevel ?? null,
        contextLabel: contextLabel ?? null,
        reason,
        detail: detail.trim().slice(0, 500),
        status: "open",
        createdAt: serverTimestamp(),
      })
      setSubmitted(true)
      setOpen(false)
    } catch (err) {
      console.error("Failed to submit content report:", err)
      setError("Could not send your report right now. Try again.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="inline-block">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={
            compact
              ? "inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-hairline bg-surface px-2.5 py-1 text-caption font-medium text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
              : "inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 py-1.5 text-caption font-semibold text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
          }
        >
          <Flag size={13} aria-hidden="true" />
          Report a mistake
        </button>
      ) : (
        <form
          onSubmit={submit}
          className="mt-2 w-full max-w-md space-y-2.5 rounded-xl border border-hairline bg-surface-raised p-3.5 text-left shadow-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-caption font-semibold text-foreground">
              Flag an issue{contextLabel ? ` · ${contextLabel}` : ""}
            </p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close report form"
              className="text-muted hover:text-foreground"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
          <label className="block text-caption text-muted">
            What looks wrong?
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="select-premium mt-1 text-caption"
            >
              {REASONS.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-caption text-muted">
            Short note <span className="text-subtle">(optional)</span>
            <textarea
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              rows={2}
              maxLength={500}
              placeholder="Tell us which step or answer looks wrong..."
              className="input-premium mt-1 w-full text-caption"
            />
          </label>
          {error && (
            <p role="alert" className="text-caption font-medium text-danger">
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={submitting}
              className="btn-primary min-h-[36px] px-3 py-1.5 text-caption"
            >
              {submitting && <Loader2 size={13} className="animate-spin" aria-hidden="true" />}
              {submitting ? "Sending…" : "Send report"}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="btn-secondary min-h-[36px] px-3 py-1.5 text-caption"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
