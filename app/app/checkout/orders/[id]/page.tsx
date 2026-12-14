import { notFound } from "next/navigation";
import Checkout from "@/components/checkout/checkout";
import { checkoutPreviewEnabled } from "@/lib/checkout/contracts";
import { isUuid } from "@/lib/institutional/contracts";
export const dynamic = "force-dynamic";
export default async function OrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!checkoutPreviewEnabled()) notFound();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  return <Checkout orderId={id} />;
}
