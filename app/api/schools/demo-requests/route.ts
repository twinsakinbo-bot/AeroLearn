import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { schoolPreviewEnabled, submitSchoolDemo } from "@/lib/school-demo-http";
export const dynamic = "force-dynamic";
export function POST(request: Request) {
  return submitSchoolDemo(
    request,
    {
      enabled: schoolPreviewEnabled(),
      hashKey: process.env.SCHOOL_DEMO_HASH_KEY,
      origin: process.env.NEXT_PUBLIC_SITE_URL,
    },
    (name, args) => getSupabaseAdmin().rpc(name, args),
  );
}
