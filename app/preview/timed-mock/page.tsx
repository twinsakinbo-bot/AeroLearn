import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { TimedMockPreviewHarness } from "@/components/mock-exams/TimedMockPreviewHarness"
import { isMockPickerPreviewEnabled } from "@/lib/mock-subject-matcher"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Timed mock preview",
  robots: { index: false, follow: false },
}

export default function TimedMockPreviewPage() {
  if (!isMockPickerPreviewEnabled()) {
    notFound()
  }
  return <TimedMockPreviewHarness />
}
