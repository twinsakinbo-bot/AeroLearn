import { createClient } from "@supabase/supabase-js";
import { isUuid } from "./contracts";
import type { ClientFactory } from "./http";
export type CostPolicy = {
  id: string;
  institution_id: string | null;
  school: string;
  term_id: string | null;
  currency: string;
  enabled: boolean;
  starts_at: string;
  ends_at: string;
  daily_limit: string;
  term_limit: string;
  learner_daily_limit: string;
  learner_daily_calls: number;
  term_reserved: string;
  term_settled: string;
  daily_reserved: string;
  daily_settled: string;
  uncertain_reserved: string;
  in_flight: number;
  warnings_enabled: boolean;
  warning_percent: number;
  pause_percent: number;
  warning: boolean;
};
export type CostEvent = {
  id: string;
  policy_id: string;
  feature: string;
  state: string;
  created_at: string;
  dispatch_at: string | null;
  finished_at: string | null;
  outcome: string | null;
  reserved_micros: string;
  final_micros: string | null;
  input_units: number | null;
  output_units: number | null;
  cached_units: number | null;
  provider_ref: string | null;
  provider_refs: Record<string, string>;
  model_verified: boolean;
  integrity_failure: boolean;
  provider: string;
  model: string;
  version: string;
  currency: string;
};
export type CostReport = {
  timezone: string;
  day: string;
  controls: {
    enabled: boolean;
    school_enabled: boolean;
    external_enabled: boolean;
    system_enabled: boolean;
  };
  school_budgets: Array<{
    institution_id: string;
    school: string;
    currency: string;
    enabled: boolean;
    daily_limit: string;
    reserved: string;
    settled: string;
    learner_daily_calls: number;
    learner_daily_limit: string;
    warnings_enabled: boolean;
    warning_percent: number;
    pause_percent: number;
  }>;
  prices: Array<{
    id: string;
    provider: string;
    model: string;
    modality: string;
    version: string;
    currency: string;
    input_rate: string;
    output_rate: string;
    cached_rate: string;
    max_input_units: number;
    max_output_units: number;
    max_input_bytes: number;
    max_images: number;
    image_input_bound: number;
    revoked: boolean;
  }>;
  policies: CostPolicy[];
  breakdown: Array<{
    policy_id: string;
    provider: string;
    model: string;
    modality: string;
    version: string;
    currency: string;
    requests: number;
    reserved_micros: string | null;
    settled_micros: string;
    uncertain: number;
    input_units: string;
    output_units: string;
    cached_units: string;
  }>;
  events: CostEvent[];
  offset: number;
  limit: number;
};
const factory: ClientFactory = (url, key, token) =>
  createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
export async function aiCostHttp(
  request: Request,
  config: { enabled: boolean; url?: string; key?: string },
  clientFactory: ClientFactory = factory,
): Promise<Response> {
  const reply = (value: unknown, status = 200) =>
    Response.json(value, {
      status,
      headers: {
        "Cache-Control": "private, no-store",
        Vary: "Authorization, X-Institution-Id",
      },
    });
  if (!config.enabled)
    return reply({ error: "Internal AI cost reporting is disabled." }, 404);
  const token = request.headers
    .get("authorization")
    ?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return reply({ error: "Sign in to continue." }, 401);
  if (!config.url || !config.key)
    return reply({ error: "Finance reporting is unavailable." }, 503);
  try {
    const client = clientFactory(config.url, config.key, token),
      auth = await client.auth.getUser(token);
    if (auth.error || !auth.data.user)
      return reply({ error: "Sign in to continue." }, 401);
    const org = request.headers.get("x-institution-id");
    if (org && !isUuid(org)) return reply({ error: "Invalid school." }, 400);
    let rpc: string, args: Record<string, unknown>;
    if (request.method === "GET") {
      const q = new URL(request.url).searchParams,
        day = q.get("day"),
        offset = q.get("offset") || "0";
      if (
        [...q.keys()].some((k) => !["day", "offset"].includes(k)) ||
        new Set(q.keys()).size !== [...q.keys()].length ||
        !/^\d{1,4}$/.test(offset) ||
        +offset > 5000 ||
        (day &&
          (!/^\d{4}-\d{2}-\d{2}$/.test(day) ||
            !Number.isFinite(Date.parse(day)) ||
            new Date(day).toISOString().slice(0, 10) !== day))
      )
        return reply({ error: "Invalid finance query." }, 400);
      rpc = "ai_cost_report";
      args = { p_org: org, p_day: day, p_offset: +offset };
    } else if (request.method === "POST") {
      const reader = request.body?.getReader();
      if (!reader) return reply({ error: "Command required." }, 400);
      let size = 0;
      const chunks: Uint8Array[] = [];
      while (true) {
        const r = await reader.read();
        if (r.done) break;
        size += r.value.byteLength;
        if (size > 2048) {
          void reader.cancel();
          return reply({ error: "Command too large." }, 413);
        }
        chunks.push(r.value);
      }
      let body: any;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        return reply({ error: "Invalid command." }, 400);
      }
      if (
        !body ||
        typeof body !== "object" ||
        Array.isArray(body) ||
        !isUuid(body.event_id)
      )
        return reply({ error: "Invalid event." }, 400);
      if (
        body.action === "recover" &&
        Object.keys(body).sort().join(",") === "action,event_id"
      ) {
        rpc = "ai_cost_recover";
        args = { p_event: body.event_id };
      } else if (
        body.action === "reconcile" &&
        Object.keys(body).sort().join(",") ===
          "action,event_id,evidence_ref,units" &&
        isUuid(body.evidence_ref) &&
        body.units &&
        typeof body.units === "object" &&
        !Array.isArray(body.units) &&
        Object.keys(body.units).sort().join(",") === "cached,input,output" &&
        Object.values(body.units).every(
          (n) =>
            Number.isSafeInteger(n) && Number(n) >= 0 && Number(n) <= 10000000,
        )
      ) {
        rpc = "ai_cost_reconcile";
        args = {
          p_event: body.event_id,
          p_units: body.units,
          p_evidence: body.evidence_ref,
        };
      } else
        return reply(
          {
            error:
              "Supply final billable units and an opaque evidence reference. No estimates or free-text notes.",
          },
          400,
        );
    } else return reply({ error: "Method not allowed." }, 405);
    const result = await client.rpc(rpc, args);
    if (result.error)
      return reply(
        {
          error:
            result.error.code === "42501"
              ? "Owner-controlled operator access and final reconciliation evidence are required."
              : result.error.code === "23505"
                ? "This event already has a different final settlement."
                : "Finance records could not be reconciled. No partial totals or guessed costs are shown.",
        },
        result.error.code === "42501"
          ? 403
          : result.error.code === "23505" || result.error.code === "54000"
            ? 409
            : 503,
      );
    return reply(result.data);
  } catch {
    return reply(
      {
        error:
          "Finance reporting is unavailable. Costs are unknown until counters recover.",
      },
      503,
    );
  }
}
