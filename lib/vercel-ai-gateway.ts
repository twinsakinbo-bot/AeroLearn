/** Wire adapter, kept separate from credential sourcing so tests need no real account. */
export const TEXT_MODEL = "google/gemini-2.5-flash-lite"
export const VOICE_MODEL = "openai/gpt-4o-mini-transcribe"
const BASE = "https://ai-gateway.vercel.sh"
const MAX_OUTPUT = 16_384
const MAX_AUDIO = 8 * 1024 * 1024

type Content = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }
type Message = { role: "system" | "user" | "assistant"; content: string | Content[] }
export type ChatOptions = { messages: Message[]; model?: string; temperature?: number; max_tokens?: number; response_format?: { type: "json_object" } }
type Reply = { choices: [{ message: { content: string }; finish_reason?: string | null }] }

export class AiGatewayError extends Error {
  constructor(public readonly httpStatus?: number) {
    super(httpStatus ? `AI Gateway is currently unavailable (${httpStatus}).` : "AI Gateway is currently unavailable.")
    this.name = "AiGatewayError"
  }
}

export function gatewayReady(env: NodeJS.ProcessEnv) {
  return env.AEROLEARN_GATEWAY_ENABLED === "true" &&
    env.AEROLEARN_GATEWAY_CREDITS_VERIFIED === "true" &&
    env.AEROLEARN_GATEWAY_PRIVACY_APPROVED === "true" &&
    (Boolean(env.AI_GATEWAY_API_KEY?.trim()) || env.VERCEL === "1")
}

export function gatewayVoiceReady(env: NodeJS.ProcessEnv) {
  return gatewayReady(env) && env.AEROLEARN_GATEWAY_VOICE_APPROVED === "true"
}

export function gatewayAlocReviewReady(env: NodeJS.ProcessEnv) {
  return gatewayReady(env) && env.AEROLEARN_GATEWAY_ALOC_REVIEW_APPROVED === "true"
}

export function gatewayLessonAutomationReady(env: NodeJS.ProcessEnv) {
  return gatewayReady(env) && env.AEROLEARN_GATEWAY_LESSON_AUTOMATION_ENABLED === "true"
}

export function gatewayAlocAutomationReady(env: NodeJS.ProcessEnv) {
  return gatewayAlocReviewReady(env) && env.AEROLEARN_GATEWAY_ALOC_SYNC_ENABLED === "true"
}

export function createGateway(options: {
  env: NodeJS.ProcessEnv
  token: () => Promise<string>
  fetcher: typeof fetch
}) {
  const { env, token, fetcher } = options
  // Free-credit teams can enforce no-training per request; retention is separately reviewed.
  const policy = (only: string) => ({ gateway: { only: [only], order: [only], models: [], disallowPromptTraining: true } })

  async function send(path: string, body: unknown, timeout: number, extra: Record<string, string> = {}) {
    if (!gatewayReady(env)) throw new AiGatewayError(503)
    try {
      const bearer = await token()
      if (!bearer) throw new AiGatewayError(503)
      const response = await fetcher(BASE + path, {
        method: "POST",
        headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json", ...extra },
        body: JSON.stringify(body),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(timeout),
      })
      if (!response.ok) throw new AiGatewayError(response.status)
      return await response.json() as unknown
    } catch (error) {
      if (error instanceof AiGatewayError) throw error
      // Never return or log the upstream body, credentials, or original inputs.
      throw new AiGatewayError()
    }
  }

  return {
    async chat({ messages, model, max_tokens, temperature, response_format }: ChatOptions, timeout = 60_000): Promise<Reply> {
      if (model && model !== TEXT_MODEL) throw new AiGatewayError(503)
      if (max_tokens !== undefined && (!Number.isInteger(max_tokens) || max_tokens <= 0 || max_tokens > MAX_OUTPUT)) {
        throw new AiGatewayError(400)
      }
      const data = await send("/v1/chat/completions", {
        model: TEXT_MODEL, messages, max_tokens: max_tokens ?? 1800, temperature, response_format,
        providerOptions: policy("vertex"),
      }, timeout) as Partial<Reply> | null
      const choice = data?.choices?.[0]
      if (typeof choice?.message?.content !== "string" || !choice.message.content.trim()) throw new AiGatewayError()
      return { choices: [{ message: { content: choice.message.content }, finish_reason: choice.finish_reason }] }
    },
    async transcribe(file: File) {
      if (!gatewayVoiceReady(env)) throw new AiGatewayError(503)
      if (!file.size || file.size > MAX_AUDIO || file.type !== "audio/webm") throw new AiGatewayError(400)
      const data = await send("/v4/ai/transcription-model", {
        audio: Buffer.from(await file.arrayBuffer()).toString("base64"),
        mediaType: file.type,
        providerOptions: policy("openai"),
      }, 60_000, {
        "ai-gateway-protocol-version": "0.0.1",
        "ai-transcription-model-specification-version": "4",
        "ai-model-id": VOICE_MODEL,
      }) as { text?: unknown } | null
      if (typeof data?.text !== "string" || !data.text.trim()) throw new AiGatewayError()
      return data.text.trim().slice(0, 4000)
    },
  }
}
