import { notFound } from "next/navigation";
import { campaignsEnabled } from "@/lib/campaigns/contracts";
import { CampaignStudent } from "@/components/campaigns/student";
export const dynamic = "force-dynamic";
export default function PromotionsPage() {
  if (!campaignsEnabled()) notFound();
  return <CampaignStudent />;
}
