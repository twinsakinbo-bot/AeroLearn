"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { CheckCircle2, Flag, Loader2, RefreshCw, RotateCcw, XCircle } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { PageHeader } from "@/components/ui/page-header"
import { auth } from "@/lib/auth"
import { cn } from "@/lib/utils"

type ReportStatus = "open" | "resolved" | "dismissed"

interface StudentReport {
  id: string
  reportedBy: string | null
  contentType: string
  contentId: string
  subject: string | null
  classLevel: string | null
  contextLabel: string | null
  reason: string
  detail: string
  status: ReportStatus
  resolutionNote: string
  createdAt: string | null
  resolvedAt: string | null
}

interface ReportsResponse {
  reports: StudentReport[]
  counts: { open: number; resolved: number; dismissed: number; total: number }
}

const CONTENT_LABELS: Record<string, string> = {
  lesson: "Lesson",
  practice_question: "Practice question",
  mock_question: "Mock question",
}

export default function AdminReportsPage() {
  const [data, setData] = useState<ReportsResponse | null>(null)
  const [filter, setFilter] = useState<ReportStatus | "all">("open")
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")

  const load = useCallback(async () => {
    const user = auth.currentUser
    if (!user) throw new Error("Sign in as an admin first.")
    const token = await user.getIdToken()
    const res = await fetch("/api/admin/reports", {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(json.error || "Could not load student reports.")
    setData(json as ReportsResponse)
  }, [])

  useEffect(() => {
    let active = true
    load()
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load reports.")
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [load])

  const updateStatus = async (id: string, status: ReportStatus) => {
    const user = auth.currentUser
    if (!user || busyId) return
    setBusyId(id)
    setError("")
    setNotice("")
    try {
      const token = await user.getIdToken()
      const res = await fetch("/api/admin/reports", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ id, status }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || "Could not update report.")
      setNotice(`Report marked as ${status}.`)
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update report.")
    } finally {
      setBusyId(null)
    }
  }

  const visibleReports =
    data?.reports.filter((item) => (filter === "all" ? true : item.status === filter)) ?? []

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Quality"
        title="Student mistake reports"
        subtitle="Review issues flagged by students on AI lessons, curriculum practice, and mock reviews."
      />

      {error && (
        <p role="alert" className="rounded-lg border border-danger/30 bg-danger/5 p-4 text-body-sm text-danger">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-lg border border-success/30 bg-success/5 p-4 text-body-sm text-success">
          {notice}
        </p>
      )}

      {loading ? (
        <p className="flex items-center gap-2 text-body-sm text-muted">
          <Loader2 size={16} className="animate-spin" aria-hidden="true" />
          Loading student reports…
        </p>
      ) : data ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter reports by status">
              {(
                [
                  ["open", `Open (${data.counts.open})`],
                  ["resolved", `Resolved (${data.counts.resolved})`],
                  ["dismissed", `Dismissed (${data.counts.dismissed})`],
                  ["all", `All (${data.counts.total})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={filter === key}
                  onClick={() => setFilter(key)}
                  className={cn(
                    "min-h-[40px] rounded-lg border px-3.5 text-caption font-bold transition-colors",
                    filter === key
                      ? "border-brand bg-brand/[0.08] text-brand"
                      : "border-hairline bg-surface text-muted hover:text-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void load().catch((c) => setError(c instanceof Error ? c.message : "Refresh failed."))}
              className="btn-secondary btn-sm min-h-[40px]"
            >
              <RefreshCw size={15} aria-hidden="true" />
              Refresh
            </button>
          </div>

          {visibleReports.length === 0 ? (
            <div className="card p-8 text-center">
              <Flag size={24} className="mx-auto text-muted" aria-hidden="true" />
              <p className="mt-3 text-body font-semibold text-foreground">
                No {filter === "all" ? "" : `${filter} `}reports right now
              </p>
              <p className="mt-1 text-body-sm text-muted">
                When students click “Report a mistake” on a lesson, practice question, or mock review, it appears here.
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {visibleReports.map((item) => {
                const editHref =
                  item.contentType === "lesson"
                    ? `/admin/lesson-editor?lesson=${encodeURIComponent(item.contentId)}`
                    : "/admin/questions"
                return (
                  <li key={item.id} className="card space-y-3 p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone="brand">
                            {CONTENT_LABELS[item.contentType] ?? item.contentType}
                          </Badge>
                          {item.subject && <Badge tone="neutral">{item.subject}</Badge>}
                          {item.classLevel && <Badge tone="neutral">{item.classLevel}</Badge>}
                          <Badge
                            tone={
                              item.status === "open"
                                ? "warn"
                                : item.status === "resolved"
                                  ? "success"
                                  : "neutral"
                            }
                          >
                            {item.status}
                          </Badge>
                        </div>
                        <h2 className="text-body font-bold text-foreground">{item.reason}</h2>
                        {item.contextLabel && (
                          <p className="text-caption text-muted">{item.contextLabel}</p>
                        )}
                      </div>

                      <span className="text-caption text-subtle">
                        {item.createdAt
                          ? new Date(item.createdAt).toLocaleString("en-NG", {
                              timeZone: "Africa/Lagos",
                            })
                          : ""}
                      </span>
                    </div>

                    {item.detail && (
                      <p className="rounded-lg border border-hairline bg-surface-sunken p-3 text-body-sm text-foreground">
                        {item.detail}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3">
                      <Link href={editHref} className="link-inline text-caption">
                        {item.contentType === "lesson"
                          ? "Open in Lesson Editor"
                          : "Open Question Bank"}
                      </Link>

                      <div className="flex flex-wrap items-center gap-2">
                        {item.status !== "resolved" && (
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => void updateStatus(item.id, "resolved")}
                            className="btn-primary btn-sm min-h-[38px]"
                          >
                            {busyId === item.id ? (
                              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                            ) : (
                              <CheckCircle2 size={14} aria-hidden="true" />
                            )}
                            Mark resolved
                          </button>
                        )}
                        {item.status !== "dismissed" && (
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => void updateStatus(item.id, "dismissed")}
                            className="btn-secondary btn-sm min-h-[38px]"
                          >
                            <XCircle size={14} aria-hidden="true" />
                            Dismiss
                          </button>
                        )}
                        {item.status !== "open" && (
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => void updateStatus(item.id, "open")}
                            className="btn-secondary btn-sm min-h-[38px]"
                          >
                            <RotateCcw size={14} aria-hidden="true" />
                            Reopen
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      ) : null}
    </div>
  )
}
