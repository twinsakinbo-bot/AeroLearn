import { createClient } from "@supabase/supabase-js";
import { isUuid } from "./contracts";
import { parseTeachingCommand } from "./teaching-contracts";
import type { ClientFactory } from "./http";
const headers = {
  "Cache-Control": "private, no-store, max-age=0",
  Vary: "Authorization, X-Institution-Id",
};
const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers });
const caller: ClientFactory = (url, key, token) =>
  createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
export async function teachingHttp(
  request: Request,
  config: {
    enabled: boolean;
    licensingEnabled: boolean;
    url?: string;
    key?: string;
  },
  factory: ClientFactory = caller,
): Promise<Response> {
  if (!config.enabled)
    return reply(
      { error: "Institutional activities and reporting are disabled." },
      404,
    );
  const token = request.headers
    .get("authorization")
    ?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return reply({ error: "Sign in to continue." }, 401);
  if (!config.url || !config.key)
    return reply({ error: "Reporting is unavailable." }, 503);
  try {
    const client = factory(config.url, config.key, token);
    const { data: identity, error: authError } =
      await client.auth.getUser(token);
    if (authError || !identity.user)
      return reply({ error: "Sign in to continue." }, 401);
    const org = request.headers.get("x-institution-id");
    if (org !== null && !isUuid(org))
      return reply({ error: "Select a valid school." }, 400);
    let rpc: string, args: Record<string, unknown>;
    if (request.method === "GET") {
      const params = new URL(request.url).searchParams;
      const view = params.get("view") || "context";
      const allowed =
        view === "context"
          ? []
          : view === "report"
            ? ["view", "cohort_id", "program_id", "day", "offset"]
            : view === "activities"
              ? ["view", "offset"]
              : view === "content"
                ? ["view", "subject", "after"]
                : null;
      if (
        !allowed ||
        Array.from(params.keys()).some((k) => !allowed.includes(k)) ||
        new Set(params.keys()).size !== Array.from(params.keys()).length
      )
        return reply({ error: "Unsupported reporting query." }, 400);
      if (view !== "context" && !org)
        return reply({ error: "Select a school." }, 400);
      const offset = params.get("offset") || "0";
      if (!/^\d{1,4}$/.test(offset) || Number(offset) > 5000)
        return reply({ error: "Invalid page." }, 400);
      if (view === "context") {
        rpc = "institutional_teaching_context";
        args = { p_institution_id: org };
      } else if (view === "report") {
        const cohort = params.get("cohort_id"),
          program = params.get("program_id"),
          day = params.get("day") || null;
        if (
          !isUuid(cohort) ||
          !isUuid(program) ||
          (day !== null &&
            (!/^\d{4}-\d{2}-\d{2}$/.test(day) ||
              !Number.isFinite(Date.parse(day)) ||
              new Date(day).toISOString().slice(0, 10) !== day))
        )
          return reply({ error: "Invalid cohort, program or date." }, 400);
        rpc = "institutional_cohort_report";
        args = {
          p_institution_id: org,
          p_cohort_id: cohort,
          p_program_id: program,
          p_day: day,
          p_offset: Number(offset),
        };
      } else if (view === "activities") {
        rpc = "institutional_assigned_activities";
        args = { p_institution_id: org, p_offset: Number(offset) };
      } else {
        const subject = params.get("subject"),
          after = params.get("after") || "";
        if (!subject || subject.length > 100 || after.length > 200)
          return reply({ error: "Choose a subject." }, 400);
        rpc = "institutional_activity_content";
        args = { p_institution_id: org, p_subject: subject, p_after: after };
      }
    } else if (request.method === "POST") {
      const reader = request.body?.getReader();
      if (!reader) return reply({ error: "Invalid command." }, 400);
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 16384) {
          await reader.cancel();
          return reply({ error: "Command too large." }, 413);
        }
        chunks.push(value);
      }
      let body: unknown;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        return reply({ error: "Invalid command." }, 400);
      }
      const command = parseTeachingCommand(body);
      if (!command || command.institution_id !== org)
        return reply({ error: "Invalid command or mismatched school." }, 400);
      if (
        ["start", "create_program"].includes(command.action) &&
        !config.licensingEnabled
      )
        return reply({ error: "School activity access is disabled." }, 403);
      rpc = "institutional_teaching_command";
      args = {
        p_institution_id: org,
        p_action: command.action,
        p_payload: command.payload,
      };
    } else return reply({ error: "Method not allowed." }, 405);
    const { data, error } = await client.rpc(rpc, args);
    if (error) {
      if (error.code === "42501")
        return reply(
          {
            error:
              "Access is restricted. Check your current cohort assignment, school membership, entitlement and activity window.",
          },
          403,
        );
      if (error.code === "54000")
        return reply(
          {
            error:
              "Reporting capacity was exceeded. No partial totals are shown.",
          },
          409,
        );
      if (error.code === "23505")
        return reply(
          {
            error:
              "This term already has assigned activities, or the request identity is in use.",
          },
          409,
        );
      if (error.code === "22023")
        return reply(
          {
            error:
              "Check the activity window, approved question selection or complete answer set.",
          },
          400,
        );
      return reply(
        { error: "The activity or report could not be loaded. Retry." },
        503,
      );
    }
    return reply(data);
  } catch {
    return reply(
      { error: "Reporting is temporarily unavailable. Retry." },
      503,
    );
  }
}
