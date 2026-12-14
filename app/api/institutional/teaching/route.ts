import { teachingHttp } from "@/lib/institutional/teaching-http";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const handle = (request: Request) =>
  teachingHttp(request, {
    enabled:
      process.env.INSTITUTIONAL_MVP_ENABLED === "true" &&
      process.env.INSTITUTIONAL_REPORTS_ENABLED === "true",
    licensingEnabled: process.env.INSTITUTIONAL_LICENSING_ENABLED === "true",
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
export const GET = handle;
export const POST = handle;
