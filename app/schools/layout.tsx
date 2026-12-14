import { schoolPreviewEnabled } from "@/lib/school-demo-http";
import { PartnershipUnavailable } from "@/components/marketing/partnership-unavailable";
/** A static unavailable view must not depend on a streamed error's hydration. */
export default function SchoolsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!schoolPreviewEnabled()) return <PartnershipUnavailable />;
  return children;
}
