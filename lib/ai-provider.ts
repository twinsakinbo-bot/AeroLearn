import "server-only";
import { AiCostError, meteredAttempt } from "./ai-cost-core";
import { currentAiScope, financeLedger, localAiStub } from "./ai-execution";
const COARENA_BASE = "https://coarena.ai/api/v1",
  AETHER_BASE = "https://obasi-ai.vercel.app/api/v1";
const synthetic = process.env.AI_PROVIDER_MODE === "stub";
const coarenaKey = process.env.COARENA_API_KEY?.trim() || "",
  legacyKey = process.env.AETHER_API_KEY?.trim() || "";
export const aiKey = synthetic
  ? "local-synthetic-only"
  : coarenaKey || legacyKey;
export const aiModel = synthetic
  ? process.env.AI_STUB_MODEL || "stub-ok"
  : coarenaKey
    ? process.env.COARENA_MODEL?.trim() || "mimo-v2-6-pro"
    : process.env.AETHER_MODEL?.trim() || "aether-minimax-m3-1-flash";
export const aiVisionModel = synthetic
  ? aiModel
  : coarenaKey
    ? process.env.COARENA_VISION_MODEL?.trim() || aiModel
    : process.env.AETHER_VISION_MODEL?.trim() || aiModel;
// No implicit paid backup: explicit model + separate approved price are required.
const backupModel = process.env.COARENA_BACKUP_MODEL?.trim();
type Message = {
  role: "system" | "user" | "assistant";
  content:
    | string
    | Array<
        | { type: "text"; text: string }
        | { type: "image_url"; image_url: { url: string } }
      >;
};
type Options = {
  messages: Message[];
  model?: string;
  temperature?: number;
  max_tokens?: number;
  response_format?: { type: "json_object" };
};
type Completion = {
  id?: string;
  choices: Array<{
    message: { content: string | null };
    finish_reason?: string | null;
  }>;
};
async function readResponse(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Missing provider response");
  let bytes = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const r = await reader.read();
    if (r.done) break;
    bytes += r.value.byteLength;
    if (bytes > 2097152) {
      void reader.cancel();
      throw new Error("Provider response exceeded bound");
    }
    chunks.push(r.value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
export async function chatCompletion(
  options: Options,
  timeoutMs = 60000,
): Promise<Completion> {
  const scope = currentAiScope();
  if (!aiKey)
    throw new AiCostError(503, "The approved AI provider is not configured.");
  if (synthetic && !localAiStub())
    throw new AiCostError(503, "Synthetic AI is restricted to local staging.");
  if (
    !Array.isArray(options.messages) ||
    !options.messages.length ||
    options.messages.length > 32
  )
    throw new AiCostError(400, "AI message limits exceeded.");
  let bound = 256,
    images = 0;
  for (const m of options.messages) {
    bound += 64;
    if (typeof m.content === "string") bound += Buffer.byteLength(m.content);
    else
      for (const part of m.content) {
        if (part.type === "text") bound += Buffer.byteLength(part.text);
        else if (part.type === "image_url") images++;
        else throw new AiCostError(400, "Unsupported AI input.");
      }
  }
  const provider = synthetic ? "stub" : coarenaKey ? "coarena" : "aether",
    max_tokens = options.max_tokens ?? 1024;
  const request = async (model: string, budgetMs: number) => {
    const body = { ...options, model, max_tokens };
    const result = await meteredAttempt<Completion>(
      scope,
      financeLedger,
      {
        provider,
        model,
        mode: "chat",
        bytes: Buffer.byteLength(JSON.stringify(body)),
        bound,
        images,
        output: max_tokens,
      },
      async (event) => {
        if (scope.signal.aborted)
          throw new DOMException("Cancelled", "AbortError");
        if (synthetic) {
          // No network transport, no real keys, no model-generated curriculum content.
          const result = {
            id: event,
            choices: [
              {
                message: {
                  content:
                    "Synthetic provider response. Software verification only; not teaching content.",
                },
                finish_reason: "stop",
              },
            ],
            usage: {
              prompt_tokens: 80,
              completion_tokens: 20,
              total_tokens: 100,
              prompt_tokens_details: { cached_tokens: 0 },
            },
          };
          return { body: result, ok: true };
        }
        const response = await fetch(
          `${provider === "coarena" ? COARENA_BASE : AETHER_BASE}/chat/completions`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${provider === "coarena" ? coarenaKey : legacyKey}`,
              "Content-Type": "application/json",
              "Idempotency-Key": event,
            },
            body: JSON.stringify(body),
            cache: "no-store",
            signal: AbortSignal.any([
              scope.signal,
              AbortSignal.timeout(budgetMs),
            ]),
          },
        );
        return { body: await readResponse(response), ok: response.ok };
      },
    );
    if (!result.choices?.[0]?.message?.content)
      throw new AiCostError(502, "The AI provider returned no answer.", true);
    return result;
  };
  const started = Date.now(),
    primary = options.model || aiModel;
  try {
    return await request(
      primary,
      backupModel ? Math.ceil(timeoutMs * 0.6) : timeoutMs,
    );
  } catch (error) {
    const remaining = timeoutMs - (Date.now() - started);
    if (
      !backupModel ||
      primary === backupModel ||
      remaining < 5000 ||
      scope.signal.aborted ||
      !(error instanceof AiCostError) ||
      !error.retryable
    )
      throw error;
    return request(backupModel, remaining); // Independent authorization, approved price and full reservation.
  }
}
export async function transcribeAudio(file: File): Promise<string> {
  const scope = currentAiScope();
  if (synthetic && !localAiStub())
    throw new AiCostError(503, "Synthetic AI is restricted to local staging.");
  const model = synthetic
    ? "stub-audio"
    : process.env.AETHER_TRANSCRIPTION_MODEL?.trim();
  if (!model || (!synthetic && !legacyKey))
    throw new AiCostError(
      503,
      "Approved audio provider billing is not configured.",
    );
  if (!file.size || file.size > 8388608)
    throw new AiCostError(400, "Audio size exceeds the approved limit.");
  const result = await meteredAttempt<any>(
    scope,
    financeLedger,
    {
      provider: synthetic ? "stub" : "aether",
      model,
      mode: "audio",
      bytes: file.size,
      bound: file.size,
      images: 0,
      output: 0,
    },
    async (event) => {
      if (scope.signal.aborted)
        throw new DOMException("Cancelled", "AbortError");
      if (synthetic)
        return {
          body: {
            id: event,
            text: "Synthetic audio transcript; software fixture.",
            usage: { input_bytes: file.size },
          },
          ok: true,
        };
      const form = new FormData();
      form.append("model", model);
      form.append("file", file);
      const response = await fetch(`${AETHER_BASE}/audio/transcriptions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${legacyKey}`,
          "Idempotency-Key": event,
        },
        body: form,
        cache: "no-store",
        signal: AbortSignal.any([scope.signal, AbortSignal.timeout(60000)]),
      });
      return { body: await readResponse(response), ok: response.ok };
    },
  );
  if (typeof result.text !== "string" || !result.text)
    throw new AiCostError(502, "The audio provider returned no transcript.");
  return result.text;
}
