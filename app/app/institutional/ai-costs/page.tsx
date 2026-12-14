import { notFound } from "next/navigation";
import CostPanel from "./cost-panel";
export const dynamic = "force-dynamic";
export default function CostPage() {
  if (
    process.env.INSTITUTIONAL_MVP_ENABLED !== "true" ||
    process.env.AI_COST_REPORTS_ENABLED !== "true"
  )
    notFound();
  return <CostPanel />;
}
