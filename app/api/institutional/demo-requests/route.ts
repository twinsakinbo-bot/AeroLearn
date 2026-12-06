import {
  reviewSchoolDemos,
  schoolPreviewEnabled,
} from "@/lib/school-demo-http";
export const dynamic = "force-dynamic";
function handle(request: Request) {
  return reviewSchoolDemos(request, {
    enabled:
      schoolPreviewEnabled() &&
      process.env.INSTITUTIONAL_MVP_ENABLED === "true",
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
}
export const GET = handle;
export const DELETE = handle;
