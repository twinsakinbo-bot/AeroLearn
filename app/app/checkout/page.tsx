import { notFound } from "next/navigation";
import Checkout from "@/components/checkout/checkout";
import { checkoutPreviewEnabled } from "@/lib/checkout/contracts";
export const dynamic = "force-dynamic";
export default function CheckoutPage() {
  if (!checkoutPreviewEnabled()) notFound();
  return <Checkout />;
}
