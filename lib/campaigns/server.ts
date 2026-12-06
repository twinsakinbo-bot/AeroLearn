import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
export const campaignReply = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store, max-age=0",
      Vary: "Authorization",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  });
export function campaignFailure(code?: string) {
  return campaignReply(
    {
      error:
        code === "54000"
          ? "This admission batch or preview request limit has been reached. Existing access is retained."
          : code === "42501"
            ? "This invitation or campaign is unavailable for your account."
            : ["22023", "23514", "23505", "22P02", "22007"].includes(code || "")
              ? "This action is unavailable. Check eligibility, invitation expiry and campaign status, then refresh."
              : "Campaign status is temporarily unavailable. Your saved learning and existing access are retained.",
    },
    code === "54000"
      ? 429
      : code === "42501"
        ? 403
        : ["22023", "23514", "23505", "22P02", "22007"].includes(code || "")
          ? 409
          : 503,
  );
}
export async function campaignCommand(
  actor: string,
  action: string,
  campaign: string | null,
  payload = {},
) {
  return getSupabaseAdmin().rpc("campaign_command", {
    p_actor: actor,
    p_action: action,
    p_campaign: campaign,
    p_payload: payload,
  });
}
