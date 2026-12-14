import MockLearning from "@/components/retail/mock-learning";
import { retailPreviewEnabled } from "@/lib/retail/contracts";
export const dynamic = "force-dynamic";
export default function MockPage() {
  return <MockLearning retailPreview={retailPreviewEnabled()} />;
}
