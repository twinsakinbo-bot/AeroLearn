import { notFound } from "next/navigation";
import { campaignsEnabled } from "@/lib/campaigns/contracts";
import { CampaignAdministration } from "@/components/campaigns/administration";
export const dynamic = "force-dynamic";
export default function CampaignsPage() {
  if (!campaignsEnabled()) notFound();
  return <CampaignAdministration />;
}
