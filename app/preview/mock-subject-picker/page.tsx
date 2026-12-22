import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { MockSubjectPickerPreviewHarness } from "@/components/mock-exams/MockSubjectPickerPreviewHarness"
import { isMockPickerPreviewEnabled } from "@/lib/mock-subject-matcher"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Mock Subject Picker Preview",
  robots: { index: false, follow: false },
}

export default function MockSubjectPickerPreviewPage() {
  if (!isMockPickerPreviewEnabled()) {
    notFound()
  }

  return <MockSubjectPickerPreviewHarness />
}
