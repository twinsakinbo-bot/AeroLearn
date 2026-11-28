import { notFound } from "next/navigation";
import { schoolPreviewEnabled } from "@/lib/school-demo-http";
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
  return <RequestQueue />;
}
