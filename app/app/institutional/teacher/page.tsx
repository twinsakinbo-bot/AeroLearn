import { notFound } from "next/navigation";
import TeacherPanel from "./teacher-panel";
export const dynamic = "force-dynamic";
export default function TeacherPage() {
  if (
    process.env.INSTITUTIONAL_MVP_ENABLED !== "true" ||
    process.env.INSTITUTIONAL_REPORTS_ENABLED !== "true"
  )
    notFound();
  return <TeacherPanel />;
}
