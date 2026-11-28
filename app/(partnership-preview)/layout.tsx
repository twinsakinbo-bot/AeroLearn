import { schoolPreviewEnabled } from "@/lib/school-demo-http";
import { PartnershipUnavailable } from "@/components/marketing/partnership-unavailable";
/** Close this feature before the account shell or its auth effects can mount. */
export default function PartnershipLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (
    !schoolPreviewEnabled() ||
    process.env.INSTITUTIONAL_MVP_ENABLED !== "true"
  )
    return <PartnershipUnavailable />;
  return children;
}
