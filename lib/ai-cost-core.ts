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
/** Retain only known opaque request identifiers, never arbitrary provider text. */
export function opaqueProviderReference(value: unknown): string | undefined {
  return typeof value === "string" &&
    (/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
      value,
    ) ||
      /^(?:chatcmpl|cmpl|req|resp)-[A-Za-z0-9]{8,96}$/.test(value))
    ? value
    : undefined;
}
export type Usage = { input: number; output: number; cached: number };
const natural = (n: unknown): n is number =>
  Number.isSafeInteger(n) && Number(n) >= 0;
export function billableUsage(body: any, mode: "chat" | "audio"): Usage | null {
  const u = body?.usage;
  if (!u || typeof u !== "object") return null;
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
  invoke: (event: string) => Promise<{ body: T; ok: boolean }>,
  event = crypto.randomUUID(),
): Promise<T> {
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
  const uncertain = async (outcome: string) => {
    try {
      await transition("uncertain", { outcome });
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
    const response = await invoke(event);
    const usage = billableUsage(response.body, config.mode);
    if (!usage)
      await uncertain(
        (response.body as any)?.usage ? "invalid_usage" : "missing_usage",
      );
    else {
      try {
        const settled = await transition("settle", {
          ...usage,
          provider_ref: opaqueProviderReference((response.body as any)?.id),
          duration_ms: Math.min(Date.now() - started, 3600000),
        });
        if (settled?.state !== "settled") throw new Error("Usage not settled");
      } catch {
        await uncertain("invalid_usage");
        throw new AiCostError(
          503,
          "Provider usage could not be reconciled; its reservation remains held.",
        );
      }
    }
    if (!response.ok)
      throw new AiCostError(502, "The AI provider request failed.", true);
    scope.failure = undefined;
    return response.body;
  } catch (error) {
    if (dispatched)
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
        /* Reserved, never automatically treated as free. */
      }
    }
    const safe =
      error instanceof AiCostError
        ? error
        : new AiCostError(
            503,
            "AI is temporarily unavailable; uncertain costs remain reserved.",
            true,
          );
    scope.failure = safe;
    throw safe;
  }
}
