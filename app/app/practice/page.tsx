import LegacyPractice from "@/components/retail/legacy-practice";
import { PracticePreviewSwitch } from "@/components/retail/practice-switch";
import { retailPreviewEnabled } from "@/lib/retail/contracts";
export const dynamic = "force-dynamic";
export default function PracticePage() {
  return retailPreviewEnabled() ? (
    <PracticePreviewSwitch />
  ) : (
    <LegacyPractice />
  );
}
