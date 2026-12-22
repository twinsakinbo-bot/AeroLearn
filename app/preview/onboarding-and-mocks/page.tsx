import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { OnboardingMocksPreviewHarness } from "@/components/onboarding/OnboardingMocksPreviewHarness"
import { isMockPickerPreviewEnabled } from "@/lib/mock-subject-matcher"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Onboarding & Mock Rules Preview",
  robots: { index: false, follow: false },
}

export default function OnboardingAndMocksPreviewPage() {
  if (!isMockPickerPreviewEnabled()) {
    notFound()
  }

  return <OnboardingMocksPreviewHarness />
}
