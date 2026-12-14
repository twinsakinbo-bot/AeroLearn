import { notFound } from "next/navigation";
import { schoolPreviewEnabled } from "@/lib/school-demo-http";
import AppShell from "@/app/app/layout";
import RequestQueue from "./request-queue";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Private demonstration requests",
  robots: { index: false, follow: false },
};
export default function PartnershipReview() {
  if (
    !schoolPreviewEnabled() ||
    process.env.INSTITUTIONAL_MVP_ENABLED !== "true"
  )
    notFound();
  // This route group does not inherit the client account layout. Check the
  // server flags before mounting that layout; otherwise its auth-loading UI
  // conceals notFound() and can initiate account requests on a closed route.
  return (
    <AppShell>
      <RequestQueue />
    </AppShell>
  );
}
