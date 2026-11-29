import { notFound } from "next/navigation";
import PaymentReview from "@/components/checkout/payment-review";
import { checkoutPreviewEnabled } from "@/lib/checkout/contracts";
export const dynamic = "force-dynamic";
export default function PaymentsPage() {
  if (!checkoutPreviewEnabled()) notFound();
  return <PaymentReview />;
}
