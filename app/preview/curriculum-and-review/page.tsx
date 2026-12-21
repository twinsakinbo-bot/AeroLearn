import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { CurriculumReviewPreviewHarness } from "@/components/learn/CurriculumReviewPreviewHarness"
import { isMockPickerPreviewEnabled } from "@/lib/mock-subject-matcher"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Curriculum & review preview",
  robots: { index: false, follow: false },
}

export default function CurriculumReviewPreviewPage() {
  if (!isMockPickerPreviewEnabled()) {
    notFound()
  }
  return <CurriculumReviewPreviewHarness />
}
