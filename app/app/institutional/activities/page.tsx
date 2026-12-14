import { notFound } from "next/navigation";
import AssignedActivities from "./assigned-activities";
export const dynamic = "force-dynamic";
export default function AssignedActivityPage() {
  if (
    process.env.INSTITUTIONAL_MVP_ENABLED !== "true" ||
    process.env.INSTITUTIONAL_REPORTS_ENABLED !== "true"
  )
    notFound();
  return <AssignedActivities />;
}
