"use client"

import { Trophy, Flame, Target, Clock } from "lucide-react"
import Link from "next/link"

interface ProgressMilestone {
  label: string
  detail: string
  metric: string
  icon: "target" | "flame" | "clock"
}

const SAMPLE_MILESTONES: ProgressMilestone[] = [
  {
    label: "Daily study streak",
    detail: "Build momentum one short topic at a time",
    metric: "Example: 7 days",
    icon: "flame",
  },
  {
    label: "Topic quick checks",
    detail: "See accuracy improve across your saved subjects",
    metric: "Example: 120 XP",
    icon: "target",
  },
  {
    label: "Weekly timed mocks",
    detail: "Basic includes up to 2 timed mocks each week",
    metric: "2 / week",
    icon: "clock",
  },
]

export function PublicLeaderboard() {
  return (
    <div className="card-glass overflow-hidden p-6 sm:p-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="badge-neutral mb-2">Sample preview</span>
          <h3 className="text-h3 text-foreground">Weekly Study Progress</h3>
          <p className="mt-1 text-caption text-muted">
            Your streaks, XP, and mock readiness update automatically as you study.
          </p>
        </div>
        <Trophy className="h-8 w-8 shrink-0 text-warn" aria-hidden="true" />
      </div>

      <div className="space-y-2.5">
        {SAMPLE_MILESTONES.map((item) => (
          <div
            key={item.label}
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-hairline bg-surface px-4 py-3.5 transition-colors hover:bg-surface-hover"
          >
            <div className="flex min-w-[12rem] flex-1 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-sunken text-brand">
                {item.icon === "flame" ? (
                  <Flame className="h-4 w-4 text-warn" aria-hidden="true" />
                ) : item.icon === "clock" ? (
                  <Clock className="h-4 w-4 text-brand" aria-hidden="true" />
                ) : (
                  <Target className="h-4 w-4 text-accent" aria-hidden="true" />
                )}
              </span>
              <div className="min-w-0">
                <p className="text-body-sm font-semibold text-foreground">{item.label}</p>
                <p className="text-xs text-muted">{item.detail}</p>
              </div>
            </div>
            <span className="shrink-0 rounded-md bg-surface-sunken px-2.5 py-1 text-caption font-semibold text-foreground tabular-nums">
              {item.metric}
            </span>
          </div>
        ))}
      </div>

      <Link
        href="/auth/signup"
        className="btn-secondary btn-block mt-6 min-h-[44px]"
      >
        Start tracking your progress
      </Link>
    </div>
  )
}
