/** Finance-only provider boundary. No prompts or responses enter ledger arguments. */
export type AiFeature =
  | "chat"
  | "quiz"
  | "flashcards"
  | "tutor"
  | "essay"
  | "lesson-draft"
  | "lesson-pipeline"
  | "question-review";
export type AiScope = {
  actor: string | null;
  org: string | null;
  term: string | null;
  system: boolean;
  feature: AiFeature;
  signal: AbortSignal;
  failure?: AiCostError;
  uncertain?: boolean;
};
export class AiCostError extends Error {
  constructor(
    public status: number,
    message: string,
    public retryable = false,
  ) {
    super(message);
    this.name = "AiCostError";
  }
}
export type Ledger = (
  name: string,
  args: Record<string, unknown>,
) => Promise<{ data: any; error: { code?: string } | null }>;
export { opaqueProviderReference } from "./ai-provider-observation";
import {
  bodyObservation,
  type ObserveProvider,
  type ProviderObservation,
} from "./ai-provider-observation";
export type Usage = { input: number; output: number; cached: number };
const natural = (n: unknown): n is number =>
  Number.isSafeInteger(n) && Number(n) >= 0;
export function billableUsage(body: any, mode: "chat" | "audio"): Usage | null {
  const u = body?.usage;
  if (!u || typeof u !== "object" || Array.isArray(u)) return null;
  if (
    mode === "chat" &&
    (!u.prompt_tokens_details ||
      typeof u.prompt_tokens_details !== "object" ||
      Array.isArray(u.prompt_tokens_details) ||
      (u.completion_tokens_details !== undefined &&
        u.completion_tokens_details !== null &&
        (typeof u.completion_tokens_details !== "object" ||
          Array.isArray(u.completion_tokens_details))))
  )
    return null;
  if (mode === "audio")
    return natural(u.input_bytes) &&
      Object.keys(u).every((k) => k === "input_bytes")
      ? { input: u.input_bytes, output: 0, cached: 0 }
      : null;
  const input = u.prompt_tokens,
    output = u.completion_tokens,
    cached = u.prompt_tokens_details?.cached_tokens;
  if (
    ![input, output, cached].every(natural) ||
    cached > input ||
    ("total_tokens" in u && u.total_tokens !== input + output)
  )
    return null;
  if (
    Object.keys(u).some(
      (k) =>
        ![
          "prompt_tokens",
          "completion_tokens",
          "total_tokens",
          "prompt_tokens_details",
          "completion_tokens_details",
        ].includes(k),
    )
  )
    return null;
  if (
    Object.keys(u.prompt_tokens_details || {}).some(
      (k) => !["cached_tokens", "audio_tokens"].includes(k),
    ) ||
    Object.keys(u.completion_tokens_details || {}).some(
      (k) =>
        ![
          "reasoning_tokens",
          "accepted_prediction_tokens",
          "rejected_prediction_tokens",
          "audio_tokens",
        ].includes(k),
    )
  )
    return null;
  for (const details of [u.prompt_tokens_details, u.completion_tokens_details])
    if (details && "audio_tokens" in details && details.audio_tokens !== 0)
      return null;
  for (const key of [
    "reasoning_tokens",
    "accepted_prediction_tokens",
    "rejected_prediction_tokens",
  ]) {
    const value = u.completion_tokens_details?.[key];
    if (value !== undefined && (!natural(value) || value > output)) return null;
  }
  return { input, output, cached };
}
export function financeError(code?: string): AiCostError {
  return new AiCostError(
    code === "54000"
      ? 429
      : code === "42501"
        ? 403
        : code === "22023"
          ? 400
          : 503,
    code === "54000"
      ? "The approved AI budget or concurrency limit has been reached."
      : code === "42501"
        ? "AI access, context or pricing is not approved."
        : code === "22023"
          ? "This request exceeds the approved AI limits."
          : "AI cost accounting is unavailable. No new provider work is permitted.",
  );
}
export async function meteredAttempt<T>(
  scope: AiScope,
  ledger: Ledger,
  config: {
    provider: string;
    model: string;
    mode: "chat" | "audio";
    bytes: number;
    bound: number;
    images: number;
    output: number;
  },
  invoke: (
    event: string,
    observe: ObserveProvider,
  ) => Promise<{ body: T; ok: boolean; status?: number }>,
  event = crypto.randomUUID(),
): Promise<T> {
  if (scope.failure && !scope.failure.retryable) throw scope.failure;
  if (scope.uncertain) {
    const error = new AiCostError(
      503,
      "A previous provider attempt has unresolved billing; automatic redispatch is blocked.",
    );
    scope.failure = error;
    throw error;
  }
  const identity = {
    p_actor: scope.actor,
    p_org: scope.org,
    p_term: scope.term,
    p_system: scope.system,
  };
  const transition = async (
    action: string,
    units: Record<string, unknown> = {},
  ) => {
    const r = await ledger("ai_cost_transition", {
      ...identity,
      p_event: event,
      p_action: action,
      p_units: units,
    });
    if (r.error) throw financeError(r.error.code);
    return r.data;
  };
  let reserved = false,
    dispatched = false;
  const started = Date.now();
  let integrityFailure = false,
    verified = false,
    billingSettled = false;
  const captured: ProviderObservation = {
    provider_refs: {},
    model_evidence: {},
    model_mismatch: false,
  };
  const observe: ObserveProvider = async (observation) => {
    Object.assign(captured.provider_refs!, observation.provider_refs);
    Object.assign(captured.model_evidence!, observation.model_evidence);
    captured.model_mismatch = Boolean(
      captured.model_mismatch || observation.model_mismatch,
    );
    const result = await transition("observe", {
      ...captured,
      model_complete: observation.model_complete === true,
    });
    integrityFailure =
      integrityFailure ||
      captured.model_mismatch === true ||
      result?.integrity_failure === true;
    verified = result?.model_verified === true;
  };
  const uncertain = async (outcome: string) => {
    scope.uncertain = true;
    try {
      await transition("uncertain", {
        ...captured,
        outcome: integrityFailure ? "model_integrity" : outcome,
      });
    } catch {
      /* Dispatch remains held; operator recovery never assumes zero. */
    }
  };
  try {
    const r = await ledger("ai_cost_reserve", {
      ...identity,
      p_event: event,
      p_feature: scope.feature,
      p_provider: config.provider,
      p_model: config.model,
      p_modality: config.mode,
      p_input_bytes: config.bytes,
      p_input_bound: config.bound,
      p_images: config.images,
      p_output_cap: config.output,
    });
    if (r.error) throw financeError(r.error.code);
    if (r.data?.state !== "reserved" || r.data?.replayed !== false)
      throw r.data?.replayed === true
        ? new AiCostError(409, "This provider event has already been reserved.")
        : financeError();
    reserved = true;
    if (
      r.data.approved_model !== config.model ||
      r.data.pricing_contract !== "exact-model-v1"
    )
      throw financeError();
    if (scope.signal.aborted) {
      await transition("release");
      reserved = false;
      throw new AiCostError(499, "AI request cancelled before dispatch.");
    }
    // A lost dispatch acknowledgement is uncertain. Never send on an ambiguous ACK.
    dispatched = true;
    const ack = await transition("dispatch");
    if (ack?.dispatch !== true)
      throw new AiCostError(409, "Provider dispatch was already consumed.");
    const response = await invoke(event, observe);
    const failed = providerFailed(response.body, response.ok);
    // Capture body identifiers/model evidence even if usage normalization fails.
    await observe({
      ...bodyObservation(response.body, config.model),
      model_complete:
        !failed ||
        ((response.body as any)?.usage !== undefined &&
          (response.body as any)?.usage !== null),
    });
    const usage = billableUsage(response.body, config.mode);
    if (integrityFailure || ((!failed || usage !== null) && !verified))
      throw new AiCostError(
        502,
        "The served model does not match the approved pricing contract. Its cost remains uncertain.",
      );
    if (!usage)
      await uncertain(
        (response.body as any)?.usage ? "invalid_usage" : "missing_usage",
      );
    else {
      try {
        const settled = await transition("settle", {
          ...usage,
          ...captured,
          outcome: failed ? "provider_failure" : "success",
          duration_ms: Math.min(Date.now() - started, 3600000),
        });
        if (settled?.state !== "settled")
          throw new AiCostError(
            503,
            "Provider usage could not be reconciled; its reservation remains held.",
          );
        billingSettled = true;
      } catch (error) {
        await uncertain(
          error instanceof AiCostError && error.status === 400
            ? "invalid_usage"
            : "counter_failure",
        );
        throw error;
      }
    }
    if (failed)
      throw providerFailure(
        response.body,
        response.status ?? (response.ok ? 200 : 502),
        usage !== null && verified,
      );
    scope.failure = undefined;
    return response.body;
  } catch (error) {
    if (dispatched && !billingSettled)
      await uncertain(
        scope.signal.aborted
          ? "cancelled"
          : error instanceof Error && /timeout|abort/i.test(error.name)
            ? "timeout"
            : "provider_failure",
      );
    else if (reserved) {
      try {
        await transition("release");
      } catch {
        /* Retain reservation if acknowledgement is unknown. */
      }
    }
    const safe = integrityFailure
      ? new AiCostError(
          502,
          "Provider model integrity could not be verified; its liability remains held.",
        )
      : error instanceof AiCostError
        ? error
        : new AiCostError(
            503,
            "AI is temporarily unavailable; uncertain costs remain reserved.",
          );
    scope.failure = safe;
    throw safe;
  }
}
export function providerFailed(body: unknown, httpOk: boolean): boolean {
  const b = body as any;
  return (
    !httpOk ||
    Boolean(
      b &&
        typeof b === "object" &&
        ((b.error !== undefined && b.error !== null) ||
          b.type === "error" ||
          b.success === false),
    )
  );
}
function providerFailure(
  body: unknown,
  status: number,
  billingFinal: boolean,
): AiCostError {
  const raw = (body as any)?.error?.code;
  // Closed classification, never propagate vendor messages or credential details.
  const transient = [
    "upstream_error",
    "upstream_timeout",
    "upstream_capacity",
    "server_busy",
  ].includes(raw);
  const budget =
    [
      "rate_limit_exceeded",
      "concurrency_limit_exceeded",
      "insufficient_quota",
      "insufficient_balance",
    ].includes(raw) || status === 429;
  const retryable =
    billingFinal && transient && [200, 502, 503, 504].includes(status);
  return new AiCostError(
    budget ? 429 : [401, 402, 403, 503].includes(status) ? 503 : 502,
    "The AI provider reported an error. Its reliable billable usage was recorded; unknown billing remains held.",
    retryable,
  );
}
