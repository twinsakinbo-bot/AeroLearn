import Link from "next/link"
import { cn } from "@/lib/utils"

export type PreviewRouteKey =
  | "subject-picker"
  | "onboarding-and-mocks"
  | "timed-mock"
  | "curriculum-and-review"

const PREVIEW_LINKS: readonly { key: PreviewRouteKey; href: string; label: string }[] = [
  { key: "subject-picker", href: "/preview/mock-subject-picker", label: "Subject picker" },
  { key: "onboarding-and-mocks", href: "/preview/onboarding-and-mocks", label: "Setup & rules" },
  { key: "timed-mock", href: "/preview/timed-mock", label: "Timed mock" },
  { key: "curriculum-and-review", href: "/preview/curriculum-and-review", label: "Lessons & review" },
]

/**
 * Shared wrapping navigation bar rendered inside <main> on every preview page.
 * Keeps top headers minimal on 360px phones while letting reviewers jump across slices.
 */
export function PreviewNavBar({ active }: { active: PreviewRouteKey }) {
  return (
    <nav
      aria-label="Preview screens"
      className="flex flex-wrap items-center gap-2 border-b border-hairline pb-4"
    >
      {PREVIEW_LINKS.map((item) => {
        const isCurrent = item.key === active
        return (
          <Link
            key={item.key}
            href={item.href}
            aria-current={isCurrent ? "page" : undefined}
            className={cn(
              "min-h-[44px] text-caption",
              isCurrent ? "btn-primary" : "btn-secondary",
            )}
          >
            {item.label}
          </Link>
        )
      })}
    </nav>
  )
}
