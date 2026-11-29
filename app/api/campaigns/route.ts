import { createHash, randomBytes } from "node:crypto";
import { requireUser } from "@/lib/api-auth";
import {
  campaignsEnabled,
  campaignStates,
  validTerms,
} from "@/lib/campaigns/contracts";
import {
  campaignReply,
  campaignFailure,
  campaignCommand,
} from "@/lib/campaigns/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { boundedBody } from "@/lib/checkout/server";
import { isUuid } from "@/lib/institutional/contracts";
export const dynamic = "force-dynamic";
const hash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export async function GET(request: Request) {
  if (!campaignsEnabled())
    return campaignReply({ error: "Campaign preview unavailable." }, 404);
  const gate = await requireUser(request);
  if (!gate.ok) return gate.response;
  const q = new URL(request.url).searchParams;
  if (
    [...q.keys()].some((k) => k !== "admin") ||
    q.getAll("admin").length > 1 ||
    (q.has("admin") && q.get("admin") !== "true")
  )
    return campaignReply({ error: "Choose a valid view." }, 400);
  try {
    const r = await campaignCommand(
      gate.uid,
      q.has("admin") ? "list" : "account",
      null,
    );
    return r.error ? campaignFailure(r.error.code) : campaignReply(r.data);
  } catch {
    return campaignFailure();
  }
}
export async function POST(request: Request) {
  if (!campaignsEnabled())
    return campaignReply({ error: "Campaign preview unavailable." }, 404);
  const gate = await requireUser(request);
  if (!gate.ok) return gate.response;
  let b: any;
  try {
    b = JSON.parse((await boundedBody(request, 8192)).toString("utf8"));
  } catch {
    return campaignReply({ error: "Use a valid campaign form." }, 400);
  }
  const fields: Record<string, string[]> = {
    create: ["campaignId", "terms"],
    configure: ["campaignId", "terms"],
    state: ["campaignId", "state"],
    advance: ["campaignId"],
    invite: ["campaignId", "userId"],
    inspect: ["token"],
    claim: ["token"],
  };
  if (
    !b ||
    typeof b !== "object" ||
    Array.isArray(b) ||
    typeof b.action !== "string" ||
    !Object.prototype.hasOwnProperty.call(fields, b.action) ||
    Object.keys(b).length !== fields[b.action].length + 1 ||
    Object.keys(b).some(
      (k) => k !== "action" && !fields[b.action].includes(k),
    ) ||
    (fields[b.action].includes("campaignId") && !isUuid(b.campaignId)) ||
    (["create", "configure"].includes(b.action) &&
      !validTerms(b.terms, b.action === "create")) ||
    (b.action === "state" && !campaignStates.includes(b.state)) ||
    (b.action === "invite" && !isUuid(b.userId)) ||
    (["inspect", "claim"].includes(b.action) &&
      (typeof b.token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(b.token)))
  )
    return campaignReply(
      { error: "Check the campaign form and invitation." },
      400,
    );
  try {
    const limit = await getSupabaseAdmin().rpc("campaign_request_limit", {
      p_actor: gate.uid,
    });
    if (limit.error) return campaignFailure();
    if (!limit.data) return campaignFailure("54000");
    const token =
      b.action === "invite" ? randomBytes(32).toString("base64url") : b.token;
    const payload = ["create", "configure"].includes(b.action)
      ? b.terms
      : b.action === "state"
        ? { state: b.state }
        : b.action === "invite"
          ? { userId: b.userId, tokenHash: hash(token) }
          : ["inspect", "claim"].includes(b.action)
            ? { tokenHash: hash(token) }
            : {};
    const r = await campaignCommand(
      gate.uid,
      b.action,
      b.campaignId || null,
      payload,
    );
    if (r.error) return campaignFailure(r.error.code);
    // Token returned once to the operator; never in logs, events or URL query.
    return campaignReply({
      ...r.data,
      ...(b.action === "invite" ? { token } : {}),
    });
  } catch {
    return campaignFailure();
  }
}
