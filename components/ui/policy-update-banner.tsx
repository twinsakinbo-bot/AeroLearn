"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { FileText, X } from "lucide-react"

const STORAGE_KEY = "aerolearn_policy_notice_2027_01_01_ack"

/**
 * Dismissible in-app notice informing signed-in students ahead of the
 * January 1, 2027 Terms, Privacy, Cookie, and Refund policy updates.
 */
export function PolicyUpdateBanner() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    try {
      if (localStorage.getItem(STORAGE_KEY) !== "1") {
        setVisible(true)
      }
    } catch {
      setVisible(true)
    }
  }, [])

  if (!visible) return null

  const dismiss = () => {
    setVisible(false)
    try {
      localStorage.setItem(STORAGE_KEY, "1")
    } catch {
      // Best-effort preference storage.
    }
  }

  return (
    <div
      role="region"
      aria-label="Policy update notice"
      className="mb-5 flex flex-wrap items-start gap-3 rounded-xl border border-accent/30 bg-accent/[0.06] px-4 py-3 text-body-sm text-foreground"
    >
      <FileText size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-foreground">
          Updated policies take effect on January 1, 2027
        </p>
        <p className="mt-0.5 text-caption text-muted">
          We updated our{" "}
          <Link href="/legal/terms" className="font-semibold text-accent underline-offset-2 hover:underline">
            Terms of Service
          </Link>
          ,{" "}
          <Link href="/legal/privacy" className="font-semibold text-accent underline-offset-2 hover:underline">
            Privacy Policy
          </Link>
          ,{" "}
          <Link href="/legal/cookies" className="font-semibold text-accent underline-offset-2 hover:underline">
            Cookie Policy
          </Link>
          , and{" "}
          <Link href="/legal/refunds" className="font-semibold text-accent underline-offset-2 hover:underline">
            Refund Policy
          </Link>{" "}
          to reflect curriculum-based AI practice, 2 free timed mocks per week, and calendar export.
        </p>
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss policy update notice"
        className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 py-1 text-caption font-semibold text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
      >
        <span>Got it</span>
        <X size={14} aria-hidden="true" />
      </button>
    </div>
  )
}
