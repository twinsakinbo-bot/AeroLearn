import { createHmac } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { parseDemoSubmission, UUID } from "./school-demo-contract";
import type { ClientFactory } from "./institutional/http";

const headers = {
  "Cache-Control": "private, no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};
const reply = (data: unknown, status = 200, extra = {}) =>
  Response.json(data, { status, headers: { ...headers, ...extra } });
type Config = { enabled: boolean; hashKey?: string; origin?: string };
type Rpc = (
  name: string,
  args: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { code?: string } | null }>;
export function schoolPreviewEnabled(env: NodeJS.ProcessEnv = process.env) {
  // A production build can be used locally; production hosting cannot enable this preview.
  return (
    env.SCHOOL_PARTNERSHIP_PREVIEW_ENABLED === "true" &&
    env.SCHOOL_DEMO_MODE === "dry-run" &&
    env.VERCEL_ENV !== "production"
  );
}
async function readJson(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw Error("body");
  let size = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 4096) {
      await reader.cancel();
      throw Error("large");
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
}
export async function submitSchoolDemo(
  request: Request,
  config: Config,
  rpc: Rpc,
  now = Date.now(),
): Promise<Response> {
  if (!config.enabled)
    return reply({ error: "School partnership preview is disabled." }, 404);
  if (request.method !== "POST")
    return reply({ error: "Method not allowed." }, 405);
  // Next may normalize request.url to localhost behind its local/proxy listener.
  // Pin the browser origin to explicit server configuration, never forwarded headers.
  let origin: string;
  try {
    const configured = new URL(config.origin || "");
    if (
      !/^https?:$/.test(configured.protocol) ||
      configured.origin !== config.origin
    )
      throw Error("origin");
    origin = configured.origin;
  } catch {
    return reply(
      {
        error:
          "Demonstration requests are temporarily unavailable. Nothing has been sent.",
      },
      503,
    );
  }
  if (
    request.headers.get("origin") !== origin ||
    (request.headers.has("sec-fetch-site") &&
      request.headers.get("sec-fetch-site") !== "same-origin")
  )
    return reply(
      { error: "Submit this form from the school partnership page." },
      403,
    );
  if (
    new URL(request.url).search ||
    request.headers.get("content-type")?.split(";")[0].trim() !==
      "application/json"
  )
    return reply(
      { error: "Use a JSON form submission without URL parameters." },
      400,
    );
  if (!config.hashKey || config.hashKey.length < 32)
    return reply(
      {
        error:
          "Demonstration requests are temporarily unavailable. Nothing has been sent.",
      },
      503,
    );
  let raw: unknown;
  try {
    raw = await readJson(request);
  } catch (e) {
    return reply(
      { error: "Invalid or oversized request." },
      e instanceof Error && e.message === "large" ? 413 : 400,
    );
  }
  const { submission, errors } = parseDemoSubmission(raw, now);
  if (!submission)
    return reply(
      { error: "Check the highlighted fields.", fields: errors },
      400,
    );
  // A filled honeypot never reaches storage or any delivery channel. Do not claim success.
  if (submission.website)
    return reply({ error: "This request could not be accepted." }, 400);
  const ip = (
    request.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    request.headers.get("x-real-ip") ||
    "unknown"
  ).slice(0, 128);
  // A keyed, day-scoped identifier. Neither IP nor arbitrary request headers reach the database.
  const network = createHmac("sha256", config.hashKey)
    .update(new Date(now).toISOString().slice(0, 10) + "|" + ip)
    .digest("hex");
  try {
    const { data, error } = await rpc("school_demo_submit", {
      p_request_id: submission.request_id,
      p_school: submission.school,
      p_role: submission.role,
      p_email: submission.email,
      p_preferred_time: submission.preferred_time
        ? submission.preferred_time + ":00+01:00"
        : null,
      p_adult_staff: true,
      p_network_hash: network,
    });
    if (error) {
      if (error.code === "54000")
        return reply(
          {
            error:
              "Request limit reached. Please try again later; nothing has been sent.",
          },
          429,
          { "Retry-After": "3600" },
        );
      if (error.code === "23505")
        return reply(
          {
            error:
              "This request reference belongs to different form details. Edit a field before submitting a new request.",
          },
          409,
        );
      if (error.code === "22023")
        return reply(
          { error: "Check the form details and preferred time." },
          400,
        );
      return reply(
        {
          error:
            "Demonstration requests are temporarily unavailable. Nothing has been sent.",
        },
        503,
      );
    }
    const result = data as { id?: string; mode?: string } | null;
    if (result?.id !== submission.request_id || result.mode !== "dry-run")
      throw Error("invalid receipt");
    // Do not echo contact details, counters or whether a mailbox already exists.
    return reply({ id: result.id, mode: "dry-run" }, 201);
  } catch {
    return reply(
      {
        error:
          "We could not confirm the save. Retry with the same form details; no email has been sent.",
      },
      503,
    );
  }
}
const caller: ClientFactory = (url, key, token) =>
  createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
export async function reviewSchoolDemos(
  request: Request,
  config: { enabled: boolean; url?: string; key?: string },
  factory: ClientFactory = caller,
) {
  if (!config.enabled)
    return reply({ error: "School partnership preview is disabled." }, 404);
  const authorization = request.headers.get("authorization");
  if (!authorization || !/^Bearer \S+$/i.test(authorization))
    return reply({ error: "Sign in as an authorized operator." }, 401);
  if (!config.url || !config.key)
    return reply({ error: "Private request review is unavailable." }, 503);
  const url = new URL(request.url),
    keys = [...url.searchParams.keys()];
  if (
    keys.some((k) => k !== "offset") ||
    keys.length > 1 ||
    !/^\d{1,4}$/.test(url.searchParams.get("offset") || "0") ||
    Number(url.searchParams.get("offset") || 0) > 1525
  )
    return reply({ error: "Invalid review page." }, 400);
  try {
    const client = factory(config.url, config.key, authorization.slice(7));
    const { data, error } = await client.auth.getUser(authorization.slice(7));
    if (error || !data.user)
      return reply({ error: "Sign in as an authorized operator." }, 401);
    let args: Record<string, unknown> = {
        p_offset: Number(url.searchParams.get("offset") || 0),
      },
      name = "school_demo_review";
    if (request.method === "DELETE") {
      if (
        keys.length ||
        request.headers.get("content-type")?.split(";")[0] !==
          "application/json"
      )
        return reply({ error: "Invalid delete request." }, 400);
      const body = (await readJson(request)) as Record<string, unknown>;
      if (
        !body ||
        typeof body !== "object" ||
        Object.keys(body).length !== 1 ||
        typeof body.id !== "string" ||
        !UUID.test(body.id)
      )
        return reply({ error: "Invalid delete request." }, 400);
      args = { p_id: body.id };
      name = "school_demo_delete";
    } else if (request.method !== "GET")
      return reply({ error: "Method not allowed." }, 405);
    const result = await client.rpc(name, args);
    if (result.error)
      return reply(
        {
          error:
            result.error.code === "42501"
              ? "Active owner-controlled operator access is required."
              : "Private request review is unavailable.",
        },
        result.error.code === "42501" ? 403 : 503,
      );
    return reply(result.data);
  } catch {
    return reply({ error: "Private request review is unavailable." }, 503);
  }
}
