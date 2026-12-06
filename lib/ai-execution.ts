import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { NextResponse } from "next/server";
import { requireAdmin, requireSchedulerOrAdmin, requireUser } from "./api-auth";
import { getSupabaseAdmin } from "./supabase/admin";
import {
  AiCostError,
  financeError,
  type AiFeature,
  type AiScope,
  type Ledger,
} from "./ai-cost-core";
import { isUuid } from "./institutional/contracts";
const scopes = new AsyncLocalStorage<AiScope>();
export const financeLedger: Ledger = (name, args) =>
  getSupabaseAdmin().rpc(name, args) as any;
export function currentAiScope(): AiScope {
  const scope = scopes.getStore();
  if (!scope)
    throw new AiCostError(403, "AI execution requires server authorization.");
  return scope;
}
export function localAiStub(): boolean {
  return (
    process.env.AI_PROVIDER_MODE === "stub" &&
    process.env.NODE_ENV !== "production" &&
    !process.env.VERCEL_URL &&
    ["http://127.0.0.1:59321", "http://127.0.0.1:55421"].includes(
      process.env.NEXT_PUBLIC_SUPABASE_URL || "",
    ) &&
    ["http://127.0.0.1:4324", "http://127.0.0.1:4323"].includes(
      process.env.NEXT_PUBLIC_SITE_URL || "",
    )
  );
}
const response = (message: string, status: number) =>
  NextResponse.json(
    { error: message },
    {
      status,
      headers: {
        "Cache-Control": "private, no-store",
        Vary: "Authorization, X-Institution-Id, X-Institution-Term-Id",
      },
    },
  );
/** Mandatory route scope, also checked inside every shared provider invocation. */
export function withAiAuthorization(
  feature: AiFeature,
  handler: (r: Request) => Promise<Response>,
) {
  return async (request: Request): Promise<Response> => {
    const gate = await (["lesson-pipeline", "question-review"].includes(feature)
      ? requireSchedulerOrAdmin(request)
      : feature === "lesson-draft"
        ? requireAdmin(request)
        : requireUser(request));
    if (!gate.ok) return gate.response;
    const org = request.headers.get("x-institution-id"),
      term = request.headers.get("x-institution-term-id");
    if (
      (org !== null && !isUuid(org)) ||
      (term !== null && !isUuid(term)) ||
      (org === null) !== (term === null)
    )
      return response("Choose matching school and term context.", 400);
    if (
      org &&
      (process.env.INSTITUTIONAL_MVP_ENABLED !== "true" ||
        process.env.INSTITUTIONAL_LICENSING_ENABLED !== "true" ||
        process.env.INSTITUTIONAL_AI_ENABLED !== "true")
    )
      return response("School AI is disabled.", 403);
    if (process.env.AI_COST_CONTROLS_ENABLED !== "true")
      return response(
        "AI is unavailable until its prices and budgets are approved.",
        503,
      );
    if (process.env.AI_PROVIDER_MODE === "stub" && !localAiStub())
      return response(
        "Synthetic providers are restricted to isolated local staging.",
        503,
      );
    const scope: AiScope = {
      actor: gate.uid === "cron" ? null : gate.uid,
      system: gate.uid === "cron",
      org,
      term,
      feature,
      signal: request.signal,
    };
    try {
      const auth = await financeLedger("ai_cost_authorize", {
        p_actor: scope.actor,
        p_org: org,
        p_term: term,
        p_system: scope.system,
      });
      if (auth.error) throw financeError(auth.error.code);
      if (auth.data?.authorized !== true) throw financeError();
      // Read once with a hard bound; Content-Length alone is not trusted.
      if (request.body) {
        const reader = request.body.getReader(),
          chunks: Uint8Array[] = [];
        let size = 0;
        while (true) {
          const r = await reader.read();
          if (r.done) break;
          size += r.value.byteLength;
          if (size > 1048576) {
            void reader.cancel();
            return response("AI request is too large.", 413);
          }
          chunks.push(r.value);
        }
        request = new Request(request.url, {
          method: request.method,
          headers: request.headers,
          body: Buffer.concat(chunks),
          signal: request.signal,
        });
      }
      return await scopes.run(scope, async () => {
        const result = await handler(request);
        if (scope.failure && !scope.failure.retryable)
          return response(scope.failure.message, scope.failure.status);
        if (result.ok) {
          const live = await financeLedger("ai_cost_authorize", {
            p_actor: scope.actor,
            p_org: org,
            p_term: term,
            p_system: scope.system,
          });
          if (live.error) throw financeError(live.error.code);
          if (live.data?.authorized !== true) throw financeError();
        }
        if (!result.ok && scope.failure)
          return response(scope.failure.message, scope.failure.status);
        result.headers.set("Cache-Control", "private, no-store");
        result.headers.set(
          "Vary",
          "Authorization, X-Institution-Id, X-Institution-Term-Id",
        );
        return result;
      });
    } catch (error) {
      const safe =
        scope.failure && !scope.failure.retryable
          ? scope.failure
          : error instanceof AiCostError
            ? error
            : new AiCostError(
                503,
                "AI authorization or accounting is unavailable.",
              );
      return response(safe.message, safe.status);
    }
  };
}
