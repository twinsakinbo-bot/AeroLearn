import { aiCostHttp } from "@/lib/institutional/ai-cost-http";
export const dynamic = "force-dynamic";
function handle(request: Request) {
  return aiCostHttp(request, {
    enabled:
      process.env.INSTITUTIONAL_MVP_ENABLED === "true" &&
      process.env.AI_COST_REPORTS_ENABLED === "true",
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
}
export const GET = handle;
export const POST = handle;
